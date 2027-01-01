import { ArgumentsHost, Catch, HttpException, BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '@prisma/client';

// A page or limit from the address bar: anything odd becomes the usual value.
export const int = (value: string | undefined, fallback: number, max = 100000) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? Math.min(n, max) : fallback;
};
export const optionalNumber = (value?: string) => (value && Number.isFinite(Number(value)) ? Number(value) : undefined);

// What the database refuses is the caller's mistake, not a server error.
const reason = (error: unknown): HttpException | null => {
  if (error instanceof Prisma.PrismaClientValidationError) return new BadRequestException('Some fields are missing or wrong');
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return null;
  if (error.code === 'P2025') return new NotFoundException('Not found');
  if (error.code === 'P2002') return new ConflictException(`Already used: ${[error.meta?.target].flat().join(', ')}`);
  if (error.code === 'P2003') return new BadRequestException('It points to something that does not exist');
  return null;
};

@Catch()
export class DatabaseErrorFilter extends BaseExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    super.catch(reason(error) ?? error, host);
  }
}
