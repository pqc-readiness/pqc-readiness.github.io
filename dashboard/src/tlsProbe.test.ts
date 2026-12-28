import { describe, expect, test } from 'vitest'
import { clientHello, readAnswer, testInBrowser } from './tlsProbe'

const RETRY = 'cf21ad74e59a6111be1d8c021e65b891c2a211167abb8c5e079e09e2c8a8339c'
const size = (hex: string) => (hex.length / 2).toString(16).padStart(4, '0')

function serverHello(group: string, { random = RETRY, version = '0304' } = {}): string {
  const extensions = `002b0002${version}00330002${group}`
  const body = `0303${random}00130100${size(extensions)}${extensions}`
  const message = `0200${size(body)}${body}`
  return `160303${size(message)}${message}`
}
const REFUSED = '15030300020228'
const hybrid = { groups: 'X25519MLKEM768', ids: [0x11ec] }

describe('browser TLS test', () => {
  test('offers one group over TLS 1.3 only, with no key', () => {
    const hello = clientHello('a.example', [0x11ec])
    expect(hello.startsWith('160301')).toBe(true)
    expect(parseInt(hello.slice(6, 10), 16)).toBe(hello.length / 2 - 5)
    expect(hello).toContain('000a0004000211ec')
    expect(hello).toContain('002b0003020304')
    // Without ML-DSA here, a server that has only a post-quantum certificate refuses the test.
    expect(hello).toContain('000d001a0018090409050906')
    expect(hello.endsWith('003300020000')).toBe(true)
    expect(hello).toContain(Buffer.from('a.example').toString('hex'))
    expect(clientHello('192.0.2.1', [0x11ec])).not.toContain(Buffer.from('192.0.2.1').toString('hex'))
  })

  test.each([
    ['the offered group', serverHello('11ec'), 'accepted'],
    ['a refusal', REFUSED, 'refused'],
    ['an internal error', '15030300020250', 'no_answer'],
    ['a group that was not offered', serverHello('001d'), 'no_answer'],
    ['a normal ServerHello', serverHello('11ec', { random: '31'.repeat(32) }), 'no_answer'],
    ['an older TLS version', serverHello('11ec', { version: '0303' }), 'no_answer'],
    ['a cut-off answer', serverHello('11ec').slice(0, 60), 'no_answer'],
    ['something that is not TLS', Buffer.from('HTTP/1.1 400').toString('hex'), 'no_answer'],
    ['nothing', '', 'no_answer'],
  ])('reads %s', (_name, answer, result) => {
    expect(readAnswer(answer, hybrid).result).toBe(result)
  })

  const relay = (classical: string, other: string) => async (hello: string) => ({ reached: true, answer: hello.includes('000a00080006001d') ? classical : other })

  test('says no only when classical works and every hybrid group is refused', async () => {
    expect((await testInBrowser('a.example:443', relay(serverHello('001d'), REFUSED))).verdict).toBe('no_hybrid')
    expect((await testInBrowser('a.example:443', relay(REFUSED, REFUSED))).verdict).toBe('inconclusive')
    expect((await testInBrowser('a.example:443', relay(serverHello('001d'), ''))).verdict).toBe('inconclusive')
  })

  test('stops after one attempt when the host cannot be reached', async () => {
    let calls = 0
    const result = await testInBrowser('a.example:443', async () => { calls += 1; return { reached: false, answer: '' } })
    expect(calls).toBe(1)
    expect(result.verdict).toBe('inconclusive')
    expect(result.hybrid.map(({ groups }) => groups)).toEqual(['X25519MLKEM768', 'SecP256r1MLKEM768', 'SecP384r1MLKEM1024'])
  })
})
