import test from 'node:test';
import assert from 'node:assert';
import { WebSocketServer } from 'ws';

test('ws loads', () => assert.equal(typeof WebSocketServer, 'function'));
