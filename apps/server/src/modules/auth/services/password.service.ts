import { Injectable } from '@nestjs/common';
import { hash, verify, type Options } from '@node-rs/argon2';

const OPTIONS: Options = {
  // Argon2id. The const enum cannot be used with isolatedModules.
  algorithm: 2,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

/** Matches no password. Keep its parameters equal to OPTIONS. */
const DUMMY_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$sSwNj7sflemquFw7ROYdvg$mD6oyyBGdXw2FQp0CgUmL3oXry6y1lKb0L1t/ou/TrA';

@Injectable()
export class PasswordService {
  hash(password: string): Promise<string> {
    return hash(normalize(password), OPTIONS);
  }

  /** Always does the work, so that timing does not reveal which emails exist. */
  async verify(hash: string | null, password: string): Promise<boolean> {
    const matches = await verify(hash ?? DUMMY_HASH, normalize(password));
    return hash !== null && matches;
  }
}

/** Keyboards can encode the same password differently. */
function normalize(password: string): string {
  return password.normalize('NFKC');
}
