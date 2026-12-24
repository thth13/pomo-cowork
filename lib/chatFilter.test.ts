import assert from 'node:assert/strict'
import test from 'node:test'
import { isObjectionable } from './chatFilter'

test('rejects slurs, disguised spellings and calls to self-harm', () => {
  for (const text of ['you FAGGOT', 'f4gg0ts', 'ну ты и пидор', 'Kill   yourself', 'just kys', 'убей себя!']) {
    assert.equal(isObjectionable(text), true, text)
  }
})

test('keeps ordinary messages', () => {
  for (const text of [
    'Working on Nigeria and Niger maps', 'Проект про Нигерию', 'Нигер и Мали', 'хохломская роспись', 'damn, 25 minutes gone',
    'Skype call at 10:45', 'keyskys', 'выпил кофе', 'педикюр после работы', 'Kickstarter $500 @ 3pm',
  ]) {
    assert.equal(isObjectionable(text), false, text)
  }
})
