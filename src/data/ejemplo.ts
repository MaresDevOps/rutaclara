import type { Colaborador, Escenario, LatLng } from '../domain/types';

export const COLONIAS_CHALCO: Record<string, LatLng> = {
  'Chalco Centro': { lat: 19.2647, lng: -98.8975 },
  Covadonga: { lat: 19.274, lng: -98.888 },
  'Jardines de Chalco': { lat: 19.2915, lng: -98.919 },
  'Culturas de México': { lat: 19.283, lng: -98.9135 },
  'San Martín Cuautlalpan': { lat: 19.286, lng: -98.853 },
  'San Mateo Huitzilzingo': { lat: 19.242, lng: -98.932 },
  'Santa Catarina Ayotzingo': { lat: 19.251, lng: -98.923 },
};

export const LUGARES_CONOCIDOS: Record<string, LatLng> = {
  Chalco: COLONIAS_CHALCO['Chalco Centro'],
  'Cuautitlán Izcalli': { lat: 19.6605, lng: -99.2085 },
  Ecatepec: { lat: 19.6019, lng: -99.0507 },
  Nezahualcóyotl: { lat: 19.4006, lng: -99.0148 },
  Iztapalapa: { lat: 19.3574, lng: -99.0671 },
  Tlalnepantla: { lat: 19.5367, lng: -99.1947 },
  Naucalpan: { lat: 19.4785, lng: -99.2396 },
  Texcoco: { lat: 19.5111, lng: -98.8829 },
  Toluca: { lat: 19.2826, lng: -99.6557 },
  Querétaro: { lat: 20.5888, lng: -100.3899 },
};

function mulberry32(seed: number): () => number {
  return () => {
    let value = (seed += 0x6d2b79f5);
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const NOMBRES = [
  'María Fernanda',
  'José Luis',
  'Ana Sofía',
  'Juan Carlos',
  'Valeria',
  'Miguel Ángel',
  'Daniela',
  'Carlos Alberto',
  'Ximena',
  'Jorge',
  'Guadalupe',
  'Ricardo',
  'Camila',
  'Eduardo',
  'Mariana',
  'Luis Fernando',
  'Sofía',
  'Alejandro',
  'Diana',
  'Roberto',
  'Natalia',
  'Fernando',
];

const APELLIDOS = [
  'Hernández',
  'García',
  'Martínez',
  'López',
  'González',
  'Pérez',
  'Rodríguez',
  'Sánchez',
  'Ramírez',
  'Cruz',
  'Flores',
  'Gómez',
  'Morales',
  'Vázquez',
  'Jiménez',
  'Reyes',
  'Torres',
  'Díaz',
  'Ramos',
  'Castillo',
  'Ortiz',
  'Mendoza',
  'Romero',
  'Álvarez',
];

const CALLES = [
  'Calle Hidalgo',
  'Avenida Cuauhtémoc',
  'Calle Morelos',
  'Privada del Sol',
  'Calle 5 de Mayo',
  'Avenida Nacional',
  'Calle Allende',
  'Cerrada de Juárez',
];

export function escenarioEjemplo(): Escenario {
  const random = mulberry32(2026);
  const grupos: [string, number][] = [
    ['Chalco Centro', 10],
    ['Covadonga', 8],
    ['Jardines de Chalco', 7],
    ['Culturas de México', 7],
    ['San Martín Cuautlalpan', 6],
    ['San Mateo Huitzilzingo', 6],
    ['Santa Catarina Ayotzingo', 5],
  ];
  const colaboradores: Colaborador[] = [];

  for (const [colonia, cantidad] of grupos) {
    const centro = COLONIAS_CHALCO[colonia];
    for (let i = 0; i < cantidad; i += 1) {
      const latOffset = (random() * 2 - 1) * (450 / 111_320);
      const lngOffset =
        (random() * 2 - 1) * (450 / (111_320 * Math.cos((centro.lat * Math.PI) / 180)));
      const index = colaboradores.length;
      const nombre =
        `${NOMBRES[Math.floor(random() * NOMBRES.length)]} ` +
        `${APELLIDOS[Math.floor(random() * APELLIDOS.length)]} ` +
        `${APELLIDOS[Math.floor(random() * APELLIDOS.length)]}`;
      colaboradores.push({
        id: `C${String(index + 1).padStart(2, '0')}`,
        nombre,
        direccion: `${CALLES[Math.floor(random() * CALLES.length)]} ${Math.floor(random() * 890) + 100}`,
        colonia,
        ubicacion: { lat: centro.lat + latOffset, lng: centro.lng + lngOffset },
        calidad: 'exacta',
      });
    }
  }

  colaboradores.push(
    {
      id: 'C50',
      nombre: 'Rosa Elena Navarro Salgado',
      direccion: 'Cerca del mercado',
      colonia: 'Covadonga',
      ubicacion: COLONIAS_CHALCO.Covadonga,
      calidad: 'solo_colonia',
    },
    {
      id: 'C51',
      nombre: 'Emilio Torres Bautista',
      direccion: '',
      colonia: 'San Mateo Huitzilzingo',
      ubicacion: COLONIAS_CHALCO['San Mateo Huitzilzingo'],
      calidad: 'solo_colonia',
    },
    {
      id: 'C52',
      nombre: 'Paola Jiménez Ríos',
      direccion: '',
      colonia: '',
      calidad: 'sin_direccion',
    },
  );

  return {
    nombre: 'Ruta de personal Chalco – Planta Cuautitlán Izcalli',
    origenZona: 'Chalco, Estado de México',
    planta: {
      nombre: 'Planta Cuautitlán Izcalli (Parque Industrial Cuamatla)',
      ubicacion: { lat: 19.6605, lng: -99.2085 },
    },
    reglas: {
      horaEntrada: '06:00',
      margenLlegadaMin: 10,
      maxTiempoABordoMin: 120,
      maxCaminataM: 700,
      tiempoParadaMin: 1.5,
      tiempoAbordajeMin: 0.25,
      asientosReserva: 0,
      factorTrafico: 1.1,
    },
    flota: [
      {
        id: 'van',
        nombre: 'Van 15 pasajeros',
        capacidad: 15,
        costoFijo: 1600,
        costoKm: 9,
        maxParadas: 7,
        disponibles: 6,
      },
      {
        id: 'bus',
        nombre: 'Autobús 40 pasajeros',
        capacidad: 40,
        costoFijo: 3400,
        costoKm: 18,
        maxParadas: 12,
        disponibles: 3,
      },
    ],
    colaboradores,
  };
}
