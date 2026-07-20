import type {
  TimeProfile,
  TimeProfileBaseline,
  TimeProfileExplanation,
  TimeProfileRange,
  TimeProfileRequest,
  TimeProfileResolution,
} from './contracts.js';

interface LocalTime {
  minutes: number;
  text: string;
}

interface RangeMatch {
  baseline: TimeProfileBaseline;
  source: 'range' | 'fallback';
  range?: TimeProfileRange;
}

/**
 * Resolves a validated, named household profile into a deterministic baseline.
 * It has no side effects and deliberately knows nothing about HA or presence.
 */
export class TimeProfileProvider {
  constructor(private readonly profile: TimeProfile) {
    validateProfile(profile);
  }

  resolve(request: TimeProfileRequest): TimeProfileResolution {
    const localTime = localTimeAt(request.at, request.timeZone);
    const requestedMode = request.mode;
    const selectedMode = requestedMode ?? 'normal';
    const ranges = this.profile.modes[selectedMode];
    const match = ranges === undefined ? this.fallback() : this.match(ranges, localTime.minutes);
    const explanation: TimeProfileExplanation = {
      ...(requestedMode === undefined ? {} : { requestedMode }),
      selectedMode,
      source: match.source,
      localTime: localTime.text,
      ...(match.range === undefined
        ? {}
        : { range: { start: match.range.start, end: match.range.end } }),
      omittedAttributes: [],
    };

    if (match.baseline.noLighting === true) return { kind: 'no_lighting', explanation };

    const capabilities = request.capabilities;
    const attributes: { brightness_pct?: number; color_temp_kelvin?: number } = {};
    const omitted: Array<'brightness_pct' | 'color_temp_kelvin'> = [];
    if (match.baseline.brightnessPct !== undefined) {
      if (capabilities?.supportsBrightness ?? true)
        attributes.brightness_pct = match.baseline.brightnessPct;
      else omitted.push('brightness_pct');
    }
    if (match.baseline.colorTempKelvin !== undefined) {
      if (capabilities?.supportsColorTempKelvin ?? true)
        attributes.color_temp_kelvin = match.baseline.colorTempKelvin;
      else omitted.push('color_temp_kelvin');
    }

    return {
      kind: 'baseline',
      attributes,
      explanation: { ...explanation, omittedAttributes: omitted },
    };
  }

  private match(ranges: readonly TimeProfileRange[], minutes: number): RangeMatch {
    const range = ranges.find((candidate) => includesMinute(candidate, minutes));
    return range === undefined ? this.fallback() : { baseline: range, source: 'range', range };
  }

  private fallback(): RangeMatch {
    return { baseline: this.profile.fallback, source: 'fallback' };
  }
}

function validateProfile(profile: TimeProfile): void {
  if (profile.modes.normal === undefined) throw new Error('Time profile requires a normal mode');
  validateBaseline(profile.fallback, 'fallback');
  for (const [mode, ranges] of Object.entries(profile.modes)) {
    if (ranges === undefined) continue;
    if (mode.trim() === '') throw new Error('Time profile mode names cannot be empty');
    const segments: Array<{ start: number; end: number }> = [];
    for (const range of ranges) {
      const start = parseTime(range.start, `range start for ${mode}`);
      const end = parseTime(range.end, `range end for ${mode}`);
      if (start === end) throw new Error(`Time profile range for ${mode} cannot be empty`);
      validateBaseline(range, `range ${range.start}-${range.end} for ${mode}`);
      segments.push(...expandRange(start, end));
    }
    const ordered = segments.sort((left, right) => left.start - right.start);
    for (let index = 1; index < ordered.length; index += 1) {
      if (ordered[index - 1].end > ordered[index].start)
        throw new Error(`Time profile has overlapping ranges for ${mode}`);
    }
  }
}

function validateBaseline(baseline: TimeProfileBaseline, label: string): void {
  const noLighting = baseline.noLighting === true;
  if (
    noLighting &&
    (baseline.brightnessPct !== undefined || baseline.colorTempKelvin !== undefined)
  )
    throw new Error(`Time profile ${label} cannot combine noLighting with lighting attributes`);
  if (!noLighting && baseline.brightnessPct === undefined && baseline.colorTempKelvin === undefined)
    throw new Error(`Time profile ${label} must request lighting or noLighting`);
  if (
    baseline.brightnessPct !== undefined &&
    (!Number.isInteger(baseline.brightnessPct) ||
      baseline.brightnessPct < 0 ||
      baseline.brightnessPct > 100)
  )
    throw new Error(`Time profile ${label} brightnessPct must be an integer from 0 to 100`);
  if (
    baseline.colorTempKelvin !== undefined &&
    (!Number.isInteger(baseline.colorTempKelvin) || baseline.colorTempKelvin <= 0)
  )
    throw new Error(`Time profile ${label} colorTempKelvin must be a positive integer`);
}

function parseTime(value: string, label: string): number {
  const match = /^(?<hour>[01]\d|2[0-3]):(?<minute>[0-5]\d)$/.exec(value);
  if (match?.groups === undefined) throw new Error(`Time profile ${label} must use HH:MM`);
  return Number(match.groups.hour) * 60 + Number(match.groups.minute);
}

function expandRange(start: number, end: number): readonly { start: number; end: number }[] {
  if (start < end) return [{ start, end }];
  return [
    { start, end: 24 * 60 },
    { start: 0, end },
  ];
}

function includesMinute(range: TimeProfileRange, minute: number): boolean {
  const start = parseTime(range.start, `range start ${range.start}`);
  const end = parseTime(range.end, `range end ${range.end}`);
  return start < end ? minute >= start && minute < end : minute >= start || minute < end;
}

function localTimeAt(at: Date, timeZone: string): LocalTime {
  if (Number.isNaN(at.getTime())) throw new Error('Time profile request requires a valid date');
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const hour = numericPart(parts, 'hour');
  const minute = numericPart(parts, 'minute');
  return { minutes: hour * 60 + minute, text: `${pad(hour)}:${pad(minute)}` };
}

function numericPart(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes): number {
  const value = parts.find((part) => part.type === type)?.value;
  if (value === undefined) throw new Error(`Unable to resolve local ${type}`);
  return Number(value);
}

function pad(value: number): string {
  return value.toString().padStart(2, '0');
}
