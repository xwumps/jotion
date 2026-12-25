'use client';

import type { SmartEntityDto, SmartHomeDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  AppWindow,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Lightbulb,
  ListPlus,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Star,
  Unplug,
  User,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { lightsOn, moveEntity, moveRoom, openings, smartRooms } from '@/lib/smart-home';
import { IconButton } from '../../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../../ui/menu';
import { ToolPage } from '../tool-page';
import { ConnectForm } from './connect-form';
import { DevicePicker } from './device-picker';
import { FocusScenes } from './focus-scenes';
import { smartLook, SmartTile, tileGrid, useSmartText } from './tile';
import { useSmartAct, useSmartHistory, useSmartHome, useSmartHomeSettings } from './use-smart-home';

/** App „Zuhause“: Geräte aus dem eigenen Home Assistant, nach Räumen */
export function SmartHomeView({ ws }: { ws: string }) {
  const t = useTranslations('smartHome');
  const home = useSmartHome(true);
  const { select, disconnect } = useSmartHomeSettings();
  const act = useSmartAct();
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const data = home.data;
  const entities = data?.entities ?? [];
  const history = useSmartHistory(entities.some((e) => e.domain === 'sensor')).data;
  const needsLogin = !data?.connected || data.problem === 'auth';

  if (data && needsLogin)
    return (
      <ToolPage
        ws={ws}
        id="smarthome"
        actions={
          data.connected && (
            <button
              type="button"
              onClick={() => disconnect.mutate()}
              className="h-8 rounded-md px-2 text-[14px] text-fg-muted hover:bg-hover"
            >
              {t('disconnect')}
            </button>
          )
        }
      >
        {data.connected && (
          <p className="mb-6 text-center text-[14px] text-[var(--c-red)]" role="alert">
            {t('problems.auth')}
          </p>
        )}
        <ConnectForm supervisor={data.supervisor} defaultUrl={data.url} />
      </ToolPage>
    );

  const rooms = smartRooms(entities);
  const save = (list: SmartEntityDto[]) => select.mutate(list);
  const editor = (e: SmartEntityDto): ReactNode => (
    <div className="relative mt-2 flex justify-between">
      <EditButton
        label={t('edit.back', { name: e.name })}
        onClick={() => save(moveEntity(entities, e.id, -1))}
      >
        <ArrowLeft />
      </EditButton>
      <EditButton
        label={t('edit.forward', { name: e.name })}
        onClick={() => save(moveEntity(entities, e.id, 1))}
        testId="smart-forward"
      >
        <ArrowRight />
      </EditButton>
      <EditButton
        label={t('edit.favorite', { name: e.name })}
        pressed={e.favorite}
        onClick={() =>
          save(entities.map((x) => (x.id === e.id ? { ...x, favorite: !x.favorite } : x)))
        }
        testId="smart-favorite"
      >
        <Star className={cn(e.favorite && 'fill-current text-[var(--c-yellow)]')} />
      </EditButton>
      <EditButton
        label={t('edit.remove', { name: e.name })}
        onClick={() => save(entities.filter((x) => x.id !== e.id))}
        testId="smart-remove"
      >
        <X />
      </EditButton>
    </div>
  );

  return (
    <ToolPage
      ws={ws}
      id="smarthome"
      actions={
        data && (
          <>
            {entities.length > 0 && (
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                aria-pressed={editing}
                className={cn(
                  'flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[14px] [&_svg]:size-4',
                  editing ? 'bg-accent text-white hover:bg-accent-hover' : 'hover:bg-hover',
                )}
                data-testid="smart-edit"
              >
                {editing ? <Check /> : <Pencil />}
                {t(editing ? 'done' : 'arrange')}
              </button>
            )}
            <Menu>
              <MenuTrigger asChild>
                <IconButton className="size-8" aria-label={t('more')} data-testid="smart-menu">
                  <MoreHorizontal />
                </IconButton>
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem
                  icon={ListPlus}
                  onSelect={() => setPicking(true)}
                  data-testid="smart-pick"
                >
                  {t('choose')}
                </MenuItem>
                <MenuItem icon={RefreshCw} onSelect={() => void home.refetch()}>
                  {t('refresh')}
                </MenuItem>
                <MenuSeparator />
                <MenuItem
                  icon={Unplug}
                  destructive
                  onSelect={() => window.confirm(t('disconnectConfirm')) && disconnect.mutate()}
                  data-testid="smart-disconnect"
                >
                  {t('disconnect')}
                </MenuItem>
              </MenuContent>
            </Menu>
          </>
        )
      }
    >
      {data?.problem && (
        <p
          role="alert"
          className="mb-4 rounded-lg bg-[var(--cb-red)] px-3 py-2 text-[13.5px] text-[var(--c-red)]"
          data-testid="smart-problem"
        >
          {t(`problems.${data.problem}`)}
        </p>
      )}
      {data && !entities.length && (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 pb-24 text-center">
          <p className="max-w-[380px] text-balance text-[15px] text-fg-muted">{t('empty')}</p>
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-accent px-4 text-[14px] font-medium text-white hover:bg-accent-hover [&_svg]:size-4"
            data-testid="smart-pick"
          >
            <ListPlus />
            {t('choose')}
          </button>
        </div>
      )}
      {data && entities.length > 0 && (
        <>
          {!data.problem && !editing && (
            <Summary
              home={data}
              onLightsOff={() => {
                for (const entity of lightsOn(entities))
                  act.mutate({ entity, input: { action: 'off' } });
              }}
            />
          )}
          {editing && <p className="mb-2 text-[13.5px] text-fg-muted">{t('edit.hint')}</p>}
          {rooms.map((room, i) => (
            <section key={room.area ?? ''} className="mt-6 first:mt-0" data-testid="smart-room">
              {(rooms.length > 1 || room.area) && (
                <div className="mb-2.5 flex h-8 items-center gap-1">
                  <h2 className="text-[15px] font-semibold">{room.area ?? t('noRoom')}</h2>
                  {editing && rooms.length > 1 && (
                    <span className="ml-1 flex">
                      <EditButton
                        label={t('edit.roomUp', { name: room.area ?? t('noRoom') })}
                        disabled={i === 0}
                        onClick={() => save(moveRoom(entities, room.area, -1))}
                        testId="smart-room-up"
                      >
                        <ArrowUp />
                      </EditButton>
                      <EditButton
                        label={t('edit.roomDown', { name: room.area ?? t('noRoom') })}
                        disabled={i === rooms.length - 1}
                        onClick={() => save(moveRoom(entities, room.area, 1))}
                      >
                        <ArrowDown />
                      </EditButton>
                    </span>
                  )}
                </div>
              )}
              <div className={tileGrid}>
                {room.entities.map((e) => (
                  <SmartTile
                    key={e.id}
                    entity={e}
                    history={history?.[e.id]}
                    onAct={(input) => act.mutate({ entity: e, input })}
                    editor={editing ? editor(e) : undefined}
                  />
                ))}
              </div>
            </section>
          ))}
          <FocusScenes home={data} />
        </>
      )}
      {picking && <DevicePicker selected={entities} onClose={() => setPicking(false)} />}
    </ToolPage>
  );
}

function EditButton({
  label,
  pressed,
  disabled,
  onClick,
  testId,
  children,
}: {
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <IconButton
      className="size-8 disabled:opacity-30"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      data-testid={testId}
    >
      {children}
    </IconButton>
  );
}

/** Das Wichtigste oben: Wetter, wer da ist, was an oder offen ist */
function Summary({ home, onLightsOff }: { home: SmartHomeDto; onLightsOff: () => void }) {
  const t = useTranslations('smartHome.summary');
  const { text, degrees } = useSmartText();
  const lights = lightsOn(home.entities).length;
  const open = openings(home.entities).length;
  const people = home.entities.filter((e) => e.domain === 'person' && e.state === 'home');
  const weather = home.entities.find((e) => e.domain === 'weather' && e.state !== 'unavailable');
  const WeatherIcon = weather && smartLook(weather).Icon;
  const chip =
    'flex h-9 items-center gap-1.5 rounded-full border border-border bg-bg-elevated px-3 text-[13.5px] [&_svg]:size-4';
  return (
    <div
      className="jt-app-card flex flex-wrap items-center gap-x-5 gap-y-3 p-4.5"
      style={{ ['--app' as string]: 'var(--c-blue)' }}
      data-testid="smart-summary"
    >
      {weather && WeatherIcon && (
        <div className="flex items-center gap-3">
          <WeatherIcon className="size-9 text-[var(--app)]" strokeWidth={1.75} aria-hidden />
          <div>
            <div className="text-[24px] font-semibold tabular-nums leading-tight tracking-tight">
              {weather.temperature === null
                ? text(weather)
                : degrees(weather.temperature, weather.unit)}
            </div>
            {weather.temperature !== null && (
              <div className="text-[13px] text-fg-muted">{text(weather)}</div>
            )}
          </div>
        </div>
      )}
      <div className={cn('flex flex-wrap gap-2', weather && 'sm:ml-auto')}>
        {people.length > 0 && (
          <span className={chip}>
            <User className="text-[var(--c-green)]" aria-hidden />
            {t('home', { names: people.map((p) => p.name).join(', ') })}
          </span>
        )}
        {open > 0 && (
          <span className={chip}>
            <AppWindow className="text-[var(--c-orange)]" aria-hidden />
            {t('open', { count: open })}
          </span>
        )}
        <span className={chip} data-testid="smart-lights">
          <Lightbulb className={cn(lights > 0 && 'text-[var(--c-yellow)]')} aria-hidden />
          {t('lights', { count: lights })}
          {lights > 0 && (
            <button
              type="button"
              onClick={onLightsOff}
              className="-mr-1.5 ml-1 rounded-full px-2 py-0.5 font-medium text-accent hover:bg-hover touch:py-1.5"
              data-testid="smart-lights-off"
            >
              {t('lightsOff')}
            </button>
          )}
        </span>
      </div>
    </div>
  );
}
