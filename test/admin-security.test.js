'use strict';
const test=require('node:test');const {memoryStore}=require('./helpers/memory-store.cjs');const {scenario}=require('./helpers/admin-scenario.cjs');
test('delegated create/archive, approved config, policy templates, authenticator and device revocation',async()=>scenario(memoryStore()));
