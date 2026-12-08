import { BadRequestException } from '@nestjs/common';
import { ValidationError } from 'class-validator';

type MessageTranslator = (property: string, message: string) => string;

const ENGLISH_VALIDATION_MESSAGE =
  /\b(must|should|cannot|can't|unknown value|is not|has to)\b/i;

function firstNumber(message: string): string | undefined {
  return message.match(/\d+(?:\.\d+)?/)?.[0];
}

const TRANSLATORS: Record<string, MessageTranslator> = {
  whitelistValidation: (property) =>
    `La propiedad "${property}" no está permitida.`,
  unknownValue: () => 'El valor recibido no es válido.',
  isString: (property) => `${property} debe ser un texto.`,
  isNotEmpty: (property) => `${property} no puede estar vacío.`,
  isEmail: (property) => `${property} debe ser un correo electrónico válido.`,
  maxLength: (property, message) => {
    const max = firstNumber(message);
    return max
      ? `${property} no puede tener más de ${max} caracteres.`
      : `${property} supera la longitud máxima permitida.`;
  },
  minLength: (property, message) => {
    const min = firstNumber(message);
    return min
      ? `${property} debe tener al menos ${min} caracteres.`
      : `${property} no alcanza la longitud mínima requerida.`;
  },
  length: (property) => `${property} no cumple la longitud requerida.`,
  isInt: (property) => `${property} debe ser un número entero.`,
  min: (property, message) => {
    const min = firstNumber(message);
    return min
      ? `${property} debe ser mayor o igual que ${min}.`
      : `${property} es menor que el mínimo permitido.`;
  },
  max: (property, message) => {
    const max = firstNumber(message);
    return max
      ? `${property} no puede ser mayor que ${max}.`
      : `${property} supera el máximo permitido.`;
  },
  isNumber: (property) => `${property} debe ser un número válido.`,
  isBoolean: (property) => `${property} debe ser verdadero o falso.`,
  isEnum: (property, message) => {
    const values = message.split(':').slice(1).join(':').trim();
    return values
      ? `${property} debe ser uno de estos valores: ${values}.`
      : `${property} debe corresponder a una opción permitida.`;
  },
  isUuid: (property) => `${property} debe ser un identificador válido.`,
  isDateString: (property) => `${property} debe ser una fecha válida.`,
  isDate: (property) => `${property} debe ser una fecha válida.`,
  matches: (property) => `${property} no cumple el formato requerido.`,
  isArray: (property) => `${property} debe ser una lista.`,
  arrayMinSize: (property, message) => {
    const min = firstNumber(message);
    return min
      ? `${property} debe contener al menos ${min} elementos.`
      : `${property} no contiene suficientes elementos.`;
  },
  arrayMaxSize: (property, message) => {
    const max = firstNumber(message);
    return max
      ? `${property} no puede contener más de ${max} elementos.`
      : `${property} contiene demasiados elementos.`;
  },
  arrayUnique: (property) => `${property} no puede contener valores repetidos.`,
  isISO8601: (property) => `${property} debe tener una fecha ISO 8601 válida.`,
  isDefined: (property) => `${property} es obligatorio.`,
  isPositive: (property) => `${property} debe ser un número positivo.`,
  isNegative: (property) => `${property} debe ser un número negativo.`,
  isIn: (property, message) => {
    const values = message.split(':').slice(1).join(':').trim();
    return values
      ? `${property} debe ser uno de estos valores: ${values}.`
      : `${property} no corresponde a una opción permitida.`;
  },
};

function mensajesDeError(error: ValidationError, prefijo = ''): string[] {
  const propiedad = prefijo ? `${prefijo}.${error.property}` : error.property;
  const mensajes = Object.entries(error.constraints ?? {}).map(
    ([constraint, message]) => {
      if (!ENGLISH_VALIDATION_MESSAGE.test(message)) return message;
      return (
        TRANSLATORS[constraint]?.(propiedad, message) ??
        `El valor de "${propiedad}" no es válido.`
      );
    },
  );
  return [
    ...mensajes,
    ...(error.children ?? []).flatMap((child) =>
      mensajesDeError(child, propiedad),
    ),
  ];
}

export function spanishValidationException(
  errors: ValidationError[],
): BadRequestException {
  return new BadRequestException(
    errors.flatMap((error) => mensajesDeError(error)),
  );
}
