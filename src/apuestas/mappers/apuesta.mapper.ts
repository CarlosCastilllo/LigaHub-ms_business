import { ApuestaResponseDto } from '../dto/apuesta-response.dto';
import { Apuesta } from '../entities/apuesta.entity';

export class ApuestaMapper {
  static toResponseDto(entity: Apuesta): ApuestaResponseDto {
    return {
      id: entity.id,
      fecha_apuesta: entity.fecha_apuesta,
      monto: entity.monto,
      pronostico: entity.pronostico,
      cuota: entity.cuota,
      estado: entity.estado,
      valor_liquidado: entity.valor_liquidado ?? null,
      fecha_liquidacion: entity.fecha_liquidacion ?? null,
      motivo_anulacion: entity.motivo_anulacion ?? null,
      aficionado_id: entity.aficionado?.id ?? entity.aficionado_id,
      partido_id: entity.partido?.id ?? entity.partido_id,
      metodo_pago_aficionado_id:
        entity.metodo_pago_aficionado?.id ?? entity.metodo_pago_aficionado_id,
    };
  }

  static toResponseDtoList(entities: Apuesta[]): ApuestaResponseDto[] {
    return entities.map((entity) => ApuestaMapper.toResponseDto(entity));
  }
}
