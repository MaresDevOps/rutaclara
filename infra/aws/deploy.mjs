import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';
import {
  CreateTableCommand,
  DescribeTableCommand,
  DescribeTimeToLiveCommand,
  DynamoDBClient,
  UpdateTimeToLiveCommand,
  waitUntilTableExists,
} from '@aws-sdk/client-dynamodb';
import {
  AttachRolePolicyCommand,
  CreateRoleCommand,
  GetRoleCommand,
  IAMClient,
  PutRolePolicyCommand,
  UpdateAssumeRolePolicyCommand,
} from '@aws-sdk/client-iam';
import {
  AddPermissionCommand,
  CreateFunctionCommand,
  CreateFunctionUrlConfigCommand,
  GetFunctionConfigurationCommand,
  GetFunctionUrlConfigCommand,
  LambdaClient,
  PutFunctionConcurrencyCommand,
  UpdateFunctionCodeCommand,
  UpdateFunctionConfigurationCommand,
  UpdateFunctionUrlConfigCommand,
} from '@aws-sdk/client-lambda';

const REGION = process.env.AWS_REGION || 'us-east-2';
const TABLE = 'rutaclara-planes';
const ROLE = 'rutaclara-lambda';
const FUNCTION = 'rutaclara-api';
const POLICY = 'rutaclara-planes-access';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dynamodb = new DynamoDBClient({ region: REGION });
const iam = new IAMClient({ region: REGION });
const lambda = new LambdaClient({ region: REGION });

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function obtenerTabla() {
  try {
    return (await dynamodb.send(new DescribeTableCommand({ TableName: TABLE }))).Table;
  } catch (error) {
    if (error.name === 'ResourceNotFoundException') return undefined;
    throw error;
  }
}

async function asegurarTabla() {
  if (!(await obtenerTabla())) {
    await dynamodb.send(new CreateTableCommand({
      TableName: TABLE,
      BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: [
        { AttributeName: 'pk', AttributeType: 'S' },
        { AttributeName: 'sk', AttributeType: 'S' },
      ],
      KeySchema: [
        { AttributeName: 'pk', KeyType: 'HASH' },
        { AttributeName: 'sk', KeyType: 'RANGE' },
      ],
    }));
  }
  await waitUntilTableExists({ client: dynamodb, maxWaitTime: 120 }, { TableName: TABLE });
  const ttl = await dynamodb.send(new DescribeTimeToLiveCommand({ TableName: TABLE }));
  const estadoTtl = ttl.TimeToLiveDescription?.TimeToLiveStatus;
  if (estadoTtl !== 'ENABLED' && estadoTtl !== 'ENABLING') {
    await dynamodb.send(new UpdateTimeToLiveCommand({
      TableName: TABLE,
      TimeToLiveSpecification: { AttributeName: 'ttl', Enabled: true },
    }));
  }
  return (await obtenerTabla()).TableArn;
}

async function obtenerRol() {
  try {
    return (await iam.send(new GetRoleCommand({ RoleName: ROLE }))).Role;
  } catch (error) {
    if (error.name !== 'NoSuchEntityException') throw error;
    const creado = await iam.send(new CreateRoleCommand({
      RoleName: ROLE,
      AssumeRolePolicyDocument: JSON.stringify({
        Version: '2012-10-17',
        Statement: [{
          Effect: 'Allow',
          Principal: { Service: 'lambda.amazonaws.com' },
          Action: 'sts:AssumeRole',
        }],
      }),
    }));
    return creado.Role;
  }
}

async function asegurarRol(tableArn) {
  const rol = await obtenerRol();
  await iam.send(new UpdateAssumeRolePolicyCommand({
    RoleName: ROLE,
    PolicyDocument: JSON.stringify({
      Version: '2012-10-17',
      Statement: [{
        Effect: 'Allow',
        Principal: { Service: 'lambda.amazonaws.com' },
        Action: 'sts:AssumeRole',
      }],
    }),
  }));
  await iam.send(new AttachRolePolicyCommand({
    RoleName: ROLE,
    PolicyArn: 'arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole',
  }));
  await iam.send(new PutRolePolicyCommand({
    RoleName: ROLE,
    PolicyName: POLICY,
    PolicyDocument: JSON.stringify({
      Version: '2012-10-17',
      Statement: [
        {
          Effect: 'Allow',
          Action: ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query', 'dynamodb:DeleteItem'],
          Resource: tableArn,
        },
        {
          Effect: 'Allow',
          Action: 'bedrock:InvokeModel',
          Resource: [
            'arn:aws:bedrock:*::foundation-model/*',
            'arn:aws:bedrock:*:060622564696:inference-profile/*',
          ],
        },
      ],
    }),
  }));
  return rol.Arn;
}

async function esperarFuncionActiva() {
  const limite = Date.now() + 120_000;
  while (Date.now() < limite) {
    const config = await lambda.send(new GetFunctionConfigurationCommand({ FunctionName: FUNCTION }));
    if (config.State === 'Failed' || config.LastUpdateStatus === 'Failed') {
      throw new Error(`La función Lambda no quedó activa (${config.State ?? config.LastUpdateStatus}).`);
    }
    if (config.State === 'Active' && (!config.LastUpdateStatus || config.LastUpdateStatus === 'Successful')) return;
    await esperar(2_000);
  }
  throw new Error('Se agotó el tiempo esperando que Lambda terminara la actualización.');
}

async function paqueteLambda() {
  const zip = new AdmZip();
  const entrada = await readFile(path.join(root, 'infra/aws/lambda/index.mjs'));
  zip.addFile('index.mjs', entrada);
  return zip.toBuffer();
}

async function asegurarFuncion(roleArn) {
  const codigo = await paqueteLambda();
  const entorno = {
    Variables: {
      TABLA: TABLE,
      GEMINI_API_KEY: process.env.GEMINI_API_KEY ?? '',
      ...(process.env.DEBUG_BEDROCK === '1' ? { DEBUG_BEDROCK: '1' } : {}),
    },
  };
  const crear = new CreateFunctionCommand({
    FunctionName: FUNCTION,
    Runtime: 'nodejs22.x',
    Handler: 'index.handler',
    Role: roleArn,
    Description: 'API de RutaClara para guardar planes y explicar con Gemini.',
    Timeout: 25,
    MemorySize: 256,
    Code: { ZipFile: codigo },
    Environment: entorno,
  });

  let existente = false;
  const limite = Date.now() + 60_000;
  while (true) {
    try {
      await lambda.send(crear);
      break;
    } catch (error) {
      if (error.name === 'ResourceConflictException') {
        existente = true;
        break;
      }
      if (error.name !== 'InvalidParameterValueException' || Date.now() >= limite) throw error;
      await esperar(3_000);
    }
  }

  if (existente) {
    await esperarFuncionActiva();
    await lambda.send(new UpdateFunctionCodeCommand({ FunctionName: FUNCTION, ZipFile: codigo }));
    await esperarFuncionActiva();
    await lambda.send(new UpdateFunctionConfigurationCommand({
      FunctionName: FUNCTION,
      Runtime: 'nodejs22.x',
      Handler: 'index.handler',
      Role: roleArn,
      Description: 'API de RutaClara para guardar planes y explicar con Gemini.',
      Timeout: 25,
      MemorySize: 256,
      Environment: entorno,
    }));
  }
  await esperarFuncionActiva();
}

async function asegurarUrl() {
  const cors = {
    AllowOrigins: ['https://maresdevops.github.io', 'http://localhost:5173', 'http://localhost:4173'],
    AllowMethods: ['GET', 'POST', 'DELETE'],
    AllowHeaders: ['content-type'],
    MaxAge: 3600,
  };
  try {
    await lambda.send(new GetFunctionUrlConfigCommand({ FunctionName: FUNCTION }));
    const actualizada = await lambda.send(new UpdateFunctionUrlConfigCommand({
      FunctionName: FUNCTION,
      AuthType: 'NONE',
      Cors: cors,
    }));
    return actualizada.FunctionUrl;
  } catch (error) {
    if (error.name !== 'ResourceNotFoundException') throw error;
    const creada = await lambda.send(new CreateFunctionUrlConfigCommand({
      FunctionName: FUNCTION,
      AuthType: 'NONE',
      Cors: cors,
    }));
    return creada.FunctionUrl;
  }
}

async function permisoPublico(params) {
  try {
    await lambda.send(new AddPermissionCommand(params));
  } catch (error) {
    if (error.name !== 'ResourceConflictException') throw error;
  }
}

async function main() {
  const tableArn = await asegurarTabla();
  const roleArn = await asegurarRol(tableArn);
  await asegurarFuncion(roleArn);

  let concurrencia = true;
  try {
    await lambda.send(new PutFunctionConcurrencyCommand({
      FunctionName: FUNCTION,
      ReservedConcurrentExecutions: 5,
    }));
  } catch (error) {
    concurrencia = false;
    console.warn(`Aviso: no se pudo reservar concurrencia 5 (${error.name}).`);
  }

  const urlCompleta = await asegurarUrl();
  await permisoPublico({
    FunctionName: FUNCTION,
    StatementId: 'rutaclara-public-function-url',
    Action: 'lambda:InvokeFunctionUrl',
    Principal: '*',
    FunctionUrlAuthType: 'NONE',
  });
  await permisoPublico({
    FunctionName: FUNCTION,
    StatementId: 'rutaclara-public-invoke',
    Action: 'lambda:InvokeFunction',
    Principal: '*',
    InvokedViaFunctionUrl: true,
  });

  const apiUrl = urlCompleta.replace(/\/+$/, '');
  await writeFile(path.join(root, '.env.production'), `VITE_API_URL=${apiUrl}\n`, 'utf8');
  console.log(`Lambda Function URL: ${apiUrl}`);
  console.log(`DynamoDB: ${TABLE}`);
  console.log(`Concurrencia reservada: ${concurrencia ? '5' : 'no aplicada'}`);
  console.log('Configuración de compilación escrita en .env.production.');
}

main().catch((error) => {
  console.error(`Error de despliegue (${error.name ?? 'Error'}): ${error.message ?? 'sin detalle'}`);
  process.exitCode = 1;
});
