import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { EstadoMetodoPagoAficionado } from '../entities/metodo-pago-aficionado.entity';

export class CreateMetodoPagoAficionadoDto {
  // Solo una referencia enmascarada (p. ej. "**** 4242" o "***-***-4567").
  // Se rechazan 5 o mas digitos seguidos para no guardar numeros completos.
  // Puede ir vacia: si es obligatoria o no depende del tipo de metodo de pago
  // (ver validarReferenciaPorTipo en el servicio).
  @IsString()
  @MaxLength(30, { message: 'La referencia debe tener máximo 30 caracteres' })
  @Matches(/^(?!.*\d{5}).*$/, {
    message:
      'La referencia debe estar enmascarada: máximo 4 dígitos seguidos (p. ej. "**** 4242")',
  })
  referencia!: string;

  @IsOptional()
  @IsBoolean()
  predeterminado?: boolean;

  @IsOptional()
  @IsEnum(EstadoMetodoPagoAficionado)
  estado?: EstadoMetodoPagoAficionado;

  @IsUUID()
  aficionado_id!: string;

  @IsUUID()
  metodo_pago_id!: string;
}
