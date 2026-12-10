import type { Nodo } from '../engine/multimodal';

export const NODOS: Nodo[] = [
  { id: 'planta', nombre: 'Planta Cuautitlán Izcalli', lat: 19.6605, lng: -99.2085, pais: 'MX', modos: ['terrestre'] },
  { id: 'cdmx', nombre: 'CDMX · Terminal intermodal Pantaco', lat: 19.476, lng: -99.18, pais: 'MX', modos: ['terrestre', 'ferroviario'] },
  { id: 'aicm', nombre: 'Aeropuerto AICM (MEX)', lat: 19.4361, lng: -99.0719, pais: 'MX', modos: ['terrestre', 'aereo'] },
  { id: 'aifa', nombre: 'Aeropuerto AIFA (NLU)', lat: 19.7458, lng: -99.0158, pais: 'MX', modos: ['terrestre', 'aereo'] },
  { id: 'gdl', nombre: 'Guadalajara', lat: 20.6597, lng: -103.3496, pais: 'MX', modos: ['terrestre', 'ferroviario', 'aereo'] },
  { id: 'mty', nombre: 'Monterrey', lat: 25.6866, lng: -100.3161, pais: 'MX', modos: ['terrestre', 'ferroviario', 'aereo'] },
  { id: 'qro', nombre: 'Querétaro', lat: 20.5888, lng: -100.3899, pais: 'MX', modos: ['terrestre', 'ferroviario', 'aereo'] },
  { id: 'nld', nombre: 'Nuevo Laredo (cruce fronterizo)', lat: 27.4763, lng: -99.5164, pais: 'MX', modos: ['terrestre', 'ferroviario'] },
  { id: 'tij', nombre: 'Tijuana', lat: 32.5149, lng: -117.0382, pais: 'MX', modos: ['terrestre', 'aereo'] },
  { id: 'mid', nombre: 'Mérida', lat: 20.9674, lng: -89.5926, pais: 'MX', modos: ['terrestre', 'aereo'] },
  { id: 'cun', nombre: 'Cancún', lat: 21.1619, lng: -86.8515, pais: 'MX', modos: ['terrestre', 'aereo'] },
  { id: 'zlo', nombre: 'Puerto de Manzanillo', lat: 19.0522, lng: -104.3158, pais: 'MX', modos: ['terrestre', 'ferroviario', 'maritimo'] },
  { id: 'lzc', nombre: 'Puerto Lázaro Cárdenas', lat: 17.942, lng: -102.189, pais: 'MX', modos: ['terrestre', 'ferroviario', 'maritimo'] },
  { id: 'ver', nombre: 'Puerto de Veracruz', lat: 19.2, lng: -96.1333, pais: 'MX', modos: ['terrestre', 'ferroviario', 'maritimo', 'aereo'] },
  { id: 'atm', nombre: 'Puerto de Altamira', lat: 22.48, lng: -97.87, pais: 'MX', modos: ['terrestre', 'ferroviario', 'maritimo'] },
  { id: 'prg', nombre: 'Puerto Progreso', lat: 21.2833, lng: -89.6667, pais: 'MX', modos: ['terrestre', 'maritimo'] },
  { id: 'ens', nombre: 'Puerto de Ensenada', lat: 31.85, lng: -116.62, pais: 'MX', modos: ['terrestre', 'maritimo'] },
  { id: 'hou', nombre: 'Houston, EUA', lat: 29.7604, lng: -95.3698, pais: 'US', modos: ['terrestre', 'ferroviario', 'maritimo', 'aereo'] },
  { id: 'lax', nombre: 'Los Ángeles / Long Beach, EUA', lat: 33.74, lng: -118.27, pais: 'US', modos: ['terrestre', 'maritimo', 'aereo'] },
  { id: 'sha', nombre: 'Shanghái (Yangshan), China', lat: 30.62, lng: 122.07, pais: 'CN', modos: ['maritimo', 'aereo'] },
];
