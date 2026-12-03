/**
 * Configuración de la página. En principio, es el único fichero que hay que tocar.
 */
export const CONFIG = {
  // URL de la aplicación web de Google Apps Script (acaba en /exec). Véase README.md.
  // Si se deja vacía, la página funciona en «modo local»: cada propuesta se guarda
  // solo en el navegador de quien la envía (útil para probar el diseño, no para la cena).
  ENDPOINT: 'https://script.google.com/macros/s/AKfycbzj9hem3qvHKJP-IveBuFGpUcbGn73T8t91BEFWjcVyudxhYz6w2wbmA2sE7iF36N2t/exec',

  // Edición en curso y año. La edición se muestra en números romanos.
  EDICION: 6,
  ANIO: 2026,

  // Ediciones ya celebradas (cifra de la portada).
  EDICIONES_CELEBRADAS: 5,

  // Fecha de la cena, en formato 'AAAA-MM-DD'. Se usa en la portada y el calendario
  // (plazo hasta la víspera, días que faltan). null = textos genéricos.
  FECHA_CENA: '2026-12-17',

  // Segundos entre actualizaciones automáticas del listado de propuestas.
  REFRESCO_S: 120,
};
