import { CONFIG } from './config.js';
import { iniciarApp, romano } from './app.js';

// La interfaz no depende de la escena 3D: si three.js no carga o no hay WebGL,
// la página sigue funcionando y se muestra una «D» estática.
iniciarApp();

const escenario = document.getElementById('escenario');
const lienzo = document.getElementById('estatuilla');
const salida = document.getElementById('telemetria');
const formato = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

import('./scene.js')
  .then(({ iniciarEstatuilla }) =>
    iniciarEstatuilla(lienzo, {
      leyenda: `DanDIIS · ${romano(CONFIG.ANIO)}`,
      onTelemetria: (e) => {
        const v = Math.abs(e) < 0.05 ? 0 : e;
        salida.textContent = `${v > 0 ? '+' : ''}${formato.format(v)}°`;
      },
    }),
  )
  .catch((err) => {
    console.warn('Estatuilla 3D no disponible:', err);
    escenario.classList.add('sin-3d');
  });
