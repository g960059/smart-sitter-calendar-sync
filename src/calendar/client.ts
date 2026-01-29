import { google, type calendar_v3 } from 'googleapis';
import { formatInTimeZone } from 'date-fns-tz';
import type { ExistingCalendarEvent } from '../types/index.js';
import { POPPINS_MARKER, TIMEZONE } from '../types/index.js';
import { createChildLogger } from '../utils/logger.js';
import { withRetry, isRateLimitError } from '../utils/retry.js';
import { getSyncWindow } from '../utils/date.js';

const log = createChildLogger('calendar:client');

export class GoogleCalendarClient {
  private calendar: calendar_v3.Calendar;
  private calendarId: string;

  constructor(calendarId: string, serviceAccountKey: string | Record<string, unknown>) {
    this.calendarId = calendarId;

    const credentials = typeof serviceAccountKey === 'string'
      ? JSON.parse(serviceAccountKey)
      : serviceAccountKey;

    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ['https://www.googleapis.com/auth/calendar'],
    });

    this.calendar = google.calendar({ version: 'v3', auth });
  }

  async getExistingEvents(): Promise<ExistingCalendarEvent[]> {
    const syncWindow = getSyncWindow();
    const events: ExistingCalendarEvent[] = [];
    let pageToken: string | undefined;

    do {
      const response = await withRetry(
        () => this.calendar.events.list({
          calendarId: this.calendarId,
          timeMin: syncWindow.start.toISOString(),
          timeMax: syncWindow.end.toISOString(),
          singleEvents: true,
          maxResults: 250,
          pageToken,
        }),
        {
          maxAttempts: 5,
          baseDelayMs: 5000,
          shouldRetry: isRateLimitError,
        }
      );

      const items = response.data.items || [];

      for (const item of items) {
        const issueId = this.extractIssueId(item.description || '');
        if (issueId && item.id) {
          events.push({
            gcalEventId: item.id,
            issueId,
            summary: item.summary || '',
            description: item.description || '',
            start: new Date(item.start?.dateTime || item.start?.date || ''),
            end: new Date(item.end?.dateTime || item.end?.date || ''),
            startDateTime: item.start?.dateTime || undefined,
            endDateTime: item.end?.dateTime || undefined,
            startTimeZone: item.start?.timeZone || undefined,
            endTimeZone: item.end?.timeZone || undefined,
          });
        }
      }

      pageToken = response.data.nextPageToken || undefined;
    } while (pageToken);

    log.info({ count: events.length }, 'Fetched existing managed events');
    return events;
  }

  private extractIssueId(description: string): string | null {
    const regex = new RegExp(`${POPPINS_MARKER.ISSUE_ID_KEY}=(\\d+)`);
    const match = description.match(regex);
    return match ? match[1] : null;
  }

  private toCalendarDateTime(date: Date): string {
    return formatInTimeZone(date, TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX");
  }

  buildDescription(issueId: string): string {
    return [
      `${POPPINS_MARKER.ISSUE_ID_KEY}=${issueId}`,
      `${POPPINS_MARKER.URL_KEY}=${POPPINS_MARKER.URL_BASE}${issueId}`,
    ].join('\n');
  }

  async createEvent(
    summary: string,
    description: string,
    start: Date,
    end: Date
  ): Promise<string> {
    const response = await withRetry(
      () => this.calendar.events.insert({
        calendarId: this.calendarId,
        requestBody: {
          summary,
          description,
          start: {
            dateTime: this.toCalendarDateTime(start),
            timeZone: TIMEZONE,
          },
          end: {
            dateTime: this.toCalendarDateTime(end),
            timeZone: TIMEZONE,
          },
        },
      }),
      {
        maxAttempts: 5,
        baseDelayMs: 5000,
        shouldRetry: isRateLimitError,
      }
    );

    const eventId = response.data.id;
    if (!eventId) {
      throw new Error('Failed to create event: no ID returned');
    }

    log.debug({ eventId, summary }, 'Created event');
    return eventId;
  }

  async updateEvent(
    eventId: string,
    summary: string,
    description: string,
    start: Date,
    end: Date
  ): Promise<void> {
    await withRetry(
      () => this.calendar.events.update({
        calendarId: this.calendarId,
        eventId,
        requestBody: {
          summary,
          description,
          start: {
            dateTime: this.toCalendarDateTime(start),
            timeZone: TIMEZONE,
          },
          end: {
            dateTime: this.toCalendarDateTime(end),
            timeZone: TIMEZONE,
          },
        },
      }),
      {
        maxAttempts: 5,
        baseDelayMs: 5000,
        shouldRetry: isRateLimitError,
      }
    );

    log.debug({ eventId, summary }, 'Updated event');
  }

  async deleteEvent(eventId: string): Promise<void> {
    await withRetry(
      () => this.calendar.events.delete({
        calendarId: this.calendarId,
        eventId,
      }),
      {
        maxAttempts: 5,
        baseDelayMs: 5000,
        shouldRetry: isRateLimitError,
      }
    );

    log.debug({ eventId }, 'Deleted event');
  }
}
