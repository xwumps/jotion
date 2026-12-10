import { REGISTRATION_MODES, type RegistrationMode } from '@jotion/shared';
import type { PrismaService } from '../infra/prisma.service';

/** 1.2: Einstellungen der Instanz (Tabelle system_settings), mit festen Standardwerten. */
export async function registrationMode(prisma: PrismaService): Promise<RegistrationMode> {
  const row = await prisma.client.systemSetting.findUnique({ where: { key: 'registration' } });
  const value = row?.value;
  return REGISTRATION_MODES.includes(value as RegistrationMode)
    ? (value as RegistrationMode)
    : 'approval';
}

export async function setRegistrationMode(
  prisma: PrismaService,
  mode: RegistrationMode,
): Promise<void> {
  await prisma.client.systemSetting.upsert({
    where: { key: 'registration' },
    create: { key: 'registration', value: mode },
    update: { value: mode },
  });
}
