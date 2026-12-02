// La columna calculada en MySQL usa la misma clase Unicode ([[:space:]]).
export function recortarNombreLocalidad(nombre: string): string {
  return nombre.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '');
}
