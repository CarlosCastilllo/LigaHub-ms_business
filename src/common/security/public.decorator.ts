import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Ruta que no pasa por ms-security (sin token). Solo para llamadas de
 * servicios externos que se autentican de otra forma, como el webhook de
 * ePayco, que se valida con la firma SHA-256 (HU-GE-04).
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
