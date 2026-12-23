import test from 'node:test'
import assert from 'node:assert/strict'
import { pickSafiVoice } from '../src/safi/useSafiSpeech.js'

test('prefers the childlike Sandy voice used to match the intro clip', () => {
  const voice = pickSafiVoice([
    { name: 'Albert', lang: 'en-US', voiceURI: 'Albert', localService: true },
    { name: 'Samantha', lang: 'en-US', voiceURI: 'Samantha', localService: true },
    { name: 'Sandy (English (US))', lang: 'en-US', voiceURI: 'Sandy', localService: true },
    { name: 'Daniel', lang: 'en-GB', voiceURI: 'Daniel', localService: true },
  ])
  assert.equal(voice.name, 'Sandy (English (US))')
})

test('falls back to another youthful English voice when Sandy is missing', () => {
  const voice = pickSafiVoice([
    { name: 'Google US English', lang: 'en-US', voiceURI: 'Google US English' },
    { name: 'Flo (English (US))', lang: 'en-US', voiceURI: 'Flo', localService: true },
    { name: 'Eddy (English (US))', lang: 'en-US', voiceURI: 'Eddy', localService: true },
  ])
  assert.equal(voice.name, 'Flo (English (US))')
})

test('ignores non-English voices', () => {
  const voice = pickSafiVoice([
    { name: 'Carmit', lang: 'he-IL', voiceURI: 'Carmit' },
    { name: 'Samantha', lang: 'en-US', voiceURI: 'Samantha' },
  ])
  assert.equal(voice.name, 'Samantha')
})
