import { useState } from 'react';
import { clearGeminiKey, getGeminiKey, setGeminiKey } from '../ai/gemini';
import { Boton, claseInput } from './ui';

export function ClaveGemini({ onCambio, onCerrar }: { onCambio: (activa: boolean) => void; onCerrar: () => void }) {
  const [valor, setValor] = useState(getGeminiKey());
  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-900/50 p-4" onClick={onCerrar}>
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-base font-semibold">✨ Activar IA (Gemini)</h3>
        <p className="mt-1 text-sm text-slate-600">
          Pega tu clave de la API de Gemini. Se guarda <strong>solo en este navegador</strong> (localStorage) y se envía únicamente a Google.
          Si no agregas una clave, RutaClara usa Gemini desde AWS cuando está disponible; si no, conserva el modo local.
        </p>
        <a className="mt-1 inline-block text-xs text-marca-600 hover:underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
          Obtener una clave gratis en Google AI Studio →
        </a>
        <input type="password" className={`${claseInput} mt-3`} placeholder="AIza..." value={valor} onChange={(e) => setValor(e.target.value)} />
        <div className="mt-4 flex justify-end gap-2">
          {getGeminiKey() && (
            <Boton variante="fantasma" onClick={() => { clearGeminiKey(); setValor(''); onCambio(false); onCerrar(); }}>
              Quitar clave
            </Boton>
          )}
          <Boton variante="secundario" onClick={onCerrar}>Cancelar</Boton>
          <Boton disabled={!valor.trim()} onClick={() => { setGeminiKey(valor); onCambio(true); onCerrar(); }}>
            Guardar
          </Boton>
        </div>
      </div>
    </div>
  );
}
