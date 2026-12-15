import { describe, expect, it } from 'vitest';
import { describeResendError } from './resend-error';

describe('describeResendError', () => {
  it('shows the complete error as JSON: code, HTTP status and message', () => {
    const [line] = describeResendError('send', {
      name: 'validation_error',
      statusCode: 422,
      message: 'The broadcast has no recipients.',
    });
    expect(line).toBe(
      'Resend: send failed {"name":"validation_error","statusCode":422,"message":"The broadcast has no recipients."}',
    );
  });

  it('redacts what the message may echo: e-mail addresses and API keys', () => {
    const [line] = describeResendError('send', {
      name: 'validation_error',
      statusCode: 403,
      message: 'Sender updates@example.com rejected for key re_abcdefghijklmnopqrstuvwxyz0123456789',
    });
    expect(line).not.toContain('updates@example.com');
    expect(line).not.toContain('re_abcdefghijklmnopqrstuvwxyz0123456789');
    expect(line).toContain('[email]');
    expect(line).toContain('[token]');
  });

  it('caps a long message', () => {
    const [line] = describeResendError('create', {
      name: 'x',
      statusCode: 400,
      message: 'word '.repeat(200),
    });
    expect(JSON.parse(line?.slice(line.indexOf('{')) ?? '{}').message.length).toBeLessThanOrEqual(300);
  });

  it('adds the fix when the code alone proves the cause', () => {
    expect(
      describeResendError('list', { name: 'restricted_api_key', statusCode: 401, message: 'x' })[1],
    ).toMatch(/Full access/);
    expect(
      describeResendError('send', { name: 'validation_error', statusCode: 422, message: 'x' }),
    ).toHaveLength(1);
  });

  it('never throws on a missing or malformed error', () => {
    expect(describeResendError('send', null)).toEqual([
      'Resend: send failed {"name":"unknown","statusCode":null,"message":""}',
    ]);
    expect(describeResendError('send', 'boom')[0]).toContain('"name":"unknown"');
  });
});
