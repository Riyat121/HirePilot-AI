import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanResumeText, sourceDescription } from '../src/services/resumeProfile.js'

test('recover periods added at bullet boundaries without changing facts', () => {
  const source = cleanResumeText('•Node.js 20.5\n•API v2\n•React 19')
  assert.equal(sourceDescription('Node.js 20.5. API v2. React 19', source), 'Node.js 20.5 API v2 React 19')
  for (const changed of ['Node.js 20.6. API v2', 'Node.js. 20.5. API v2', 'Node.js 20.5. React 19']) {
    assert.equal(sourceDescription(changed, source), changed)
  }
})
