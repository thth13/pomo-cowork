import assert from 'node:assert/strict'
import test from 'node:test'
import { isVideo, ownsVideo } from './media'

const storage = 'https://store.public.blob.vercel-storage.com'

test('videos are recognised by their storage address', () => {
  assert.equal(isVideo(`${storage}/journal/videos/u1/clip-abc.mp4`), true)
  assert.equal(isVideo('/api/journal/images/abc123'), false)
})

test('only the account folder in our storage is accepted', () => {
  assert.equal(ownsVideo(`${storage}/journal/videos/u1/clip-abc.mp4`, 'u1', `${storage}/`), true)
  assert.equal(ownsVideo(`${storage}/journal/videos/u2/clip-abc.mp4`, 'u1', storage), false)
  assert.equal(ownsVideo(`${storage}/journal/videos/u1/../u2/clip.mp4`, 'u1', storage), false)
  assert.equal(ownsVideo(`${storage}/journal/videos/u1/clip.html`, 'u1', storage), false)
  assert.equal(ownsVideo('https://evil.example/journal/videos/u1/clip.mp4', 'u1', storage), false)
})
