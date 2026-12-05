#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createSocialSuiteServer } from './server.js';
await createSocialSuiteServer().connect(new StdioServerTransport());
