/**
 * Contenido fijo: categorías clásicas y sugerencias del comité.
 *
 * Los identificadores (id) de las categorías clásicas deben coincidir con la lista
 * CLASICAS de apps-script/Code.gs; de lo contrario, el servidor rechazará las
 * nominaciones a esas categorías.
 */

export const CLASICAS = [
  {
    id: 'clasica-donde',
    kicker: 'DanDIIS «Dónde me he metido»',
    titulo: 'a la incorporación más reciente',
    descripcion:
      'Se concede en reconocimiento a la expresión con que la persona recién llegada salió de su primera reunión de departamento.',
  },
  {
    id: 'clasica-aldana',
    kicker: 'DanDIIS «Rodrigo Aldana»',
    titulo: 'al fichaje mexicano del año',
    descripcion:
      'Sus bases tienen un grado de especificidad que ya quisieran algunos perfiles de plaza.',
  },
  {
    id: 'clasica-bobed',
    kicker: 'DanDIIS «Carlos Bobed»',
    titulo: 'al infiltrado de la noche',
    descripcion:
      'Para quien, sin pertenecer formalmente al departamento, ocupa su sitio en la mesa con absoluta naturalidad. La organización no pide credenciales; se limita a tomar nota.',
  },
  {
    id: 'clasica-tesis',
    kicker: 'DanDIIS',
    titulo: 'a la tesis más reciente',
    descripcion:
      'El tribunal ya se pronunció sobre el contenido. Este jurado se ocupa únicamente de la fecha.',
  },
  {
    id: 'clasica-honor',
    kicker: 'DanDIIS',
    titulo: 'de honor',
    descripcion: 'A una trayectoria. La organización se reserva el derecho de no precisar a cuál.',
  },
  {
    id: 'clasica-eloy',
    kicker: 'Premio «Eloy»',
    titulo: 'a la mayor cantidad de nominaciones',
    descripcion:
      'Lleva el nombre de quien lo hizo necesario. No admite candidaturas: se calcula, lo que lo convierte en el único premio del departamento con un criterio objetivo.',
    calculado: true,
  },
];

export const SUGERENCIAS = [
  '«Lazo abierto», a quien envía correos sin atender a la realimentación.',
  '«Funcionaba en simulación», a la demostración que no sobrevivió al hardware.',
  '«Guía docente», a la mejor obra de ficción del curso.',
  '«Saturación del actuador», al POD más generoso.',
  '«Error en régimen permanente», a la costumbre que ningún controlador ha logrado corregir.',
  '«Revisor 2», al comentario más constructivo recibido este año.',
  '«Ampliación de plazo», a quien ya contaba con ella.',
  '«Justificación económica», al ejercicio narrativo más ambicioso del año.',
  '«Responder a todos», al correo que debía leer una sola persona.',
];
