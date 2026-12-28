import test from 'node:test'
import assert from 'node:assert/strict'
import { matchesLocation, matchesTitle } from '../src/services/jobs/matching.js'

test('software developer search covers related Google Jobs titles', () => {
  const roles = ['Software developer']
  for (const title of ['Latest Software Engineer Fresher Openings in Hyderabad',
    'Backend Developer(Entry Level)', 'Mobile Developer (Entry Level)',
    'Remote PHP Backend Developer — Entry Level']) {
    assert.equal(matchesTitle(title, roles), true)
  }
  assert.equal(matchesTitle('AI Engineer - Remote', roles), false)
  assert.equal(matchesTitle('Full Time Job At Baseapp', roles), false)
})

test('Anywhere needs India evidence and explicit foreign locations take precedence', () => {
  const title = 'Latest Software Engineer Fresher Openings in Hyderabad'
  assert.equal(matchesLocation({ title, location: 'Anywhere' }, 'India'), true)
  assert.equal(matchesLocation({ title, location: 'London, UK' }, 'India'), false)
  assert.equal(matchesLocation({ title: 'Mobile Developer (Entry Level)', location: 'Anywhere' }, 'India'), null)
})
