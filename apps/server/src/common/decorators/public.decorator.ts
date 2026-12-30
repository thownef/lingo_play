import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'auth:isPublic';

/** Lets callers in without an access token. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
