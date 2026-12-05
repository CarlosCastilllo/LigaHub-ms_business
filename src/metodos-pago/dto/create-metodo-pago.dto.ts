import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { TipoMetodoPago } from '../entities/metodo-pago.entity';

/** HU-GC-10: método de pago del catálogo (Visa, Nequi, PSE...). */
export class CreateMetodoPagoDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'El nombre debe ser un texto' })
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @MaxLength(100, { message: 'El nombre debe tener máximo 100 caracteres' })
  nombre!: string;

  @IsEnum(TipoMetodoPago, {
    message:
      'El tipo debe ser TARJETA_CREDITO, TARJETA_DEBITO, BILLETERA_DIGITAL, PSE o EFECTIVO',
  })
  tipo!: TipoMetodoPago;

  @IsOptional()
  @IsBoolean({ message: 'Indica si el método está activo' })
  activo?: boolean;
}
