import type { ComponentKind } from '@archanalyzer/contracts';
import type { Hint } from './settings.ts';

/**
 * A framework decides what a file is. A library for validation or passwords only helps, so its
 * strength is low. Modules such as `node:util` and `node:assert` are missing, because every kind of
 * file uses them.
 *
 * `name/*` stands for every package that starts with `name/`. `node:` marks modules of Node.js.
 */
const HINTS: [Hint, string][] = [
  [{ view: 1 }, 'react-dom react-native vue svelte preact solid-js lit lit-html @mui/* @chakra-ui/* @radix-ui/* @headlessui/* @heroicons/* antd styled-components @emotion/* framer-motion lucide-react react-icons react-bootstrap clsx classnames tailwind-merge class-variance-authority d3 chart.js recharts three leaflet jquery ejs handlebars react-hook-form next/image next/link next/font next/head ink @angular/platform-browser @angular/material'],
  [{ view: 0.6, entry: 0.4 }, 'react-router react-router-dom vue-router @angular/router next/navigation next/router @tanstack/react-router'],
  [{ endpoint: 1 }, 'express fastify koa @koa/router koa-router @hapi/hapi hono restify polka fastify-plugin @fastify/* next/server @apollo/server apollo-server graphql-yoga @trpc/server cors helmet body-parser cookie-parser express-session express-rate-limit multer morgan ws socket.io commander yargs cac meow @oclif/core inquirer prompts @clack/prompts'],
  [{ endpoint: 0.6 }, 'node:http node:https node:http2 node:net node:readline node:readline/promises'],
  [{ service: 0.8 }, 'redux @reduxjs/toolkit react-redux zustand mobx jotai recoil pinia vuex xstate rxjs immer bullmq node-cron @tensorflow/* mathjs ml-matrix brain.js @nestjs/cqrs @nestjs/schedule'],
  [{ service: 0.3 }, 'bcrypt bcryptjs argon2 jsonwebtoken jose passport'],
  [{ model: 0.4 }, 'zod yup joi ajv valibot superstruct io-ts class-validator class-transformer @sinclair/typebox @nestjs/swagger @nestjs/mapped-types'],
  [{ 'data-access': 1 }, 'pg pg-promise postgres mysql mysql2 mongodb mongoose sqlite3 better-sqlite3 node:sqlite redis ioredis @prisma/client drizzle-orm knex kysely typeorm sequelize @mikro-orm/* objection idb dexie localforage lowdb level @supabase/supabase-js firebase firebase-admin @google-cloud/* @aws-sdk/* aws-sdk minio @elastic/elasticsearch memcached next-auth/adapters'],
  [{ 'data-access': 0.8 }, 'axios ky got node-fetch undici superagent graphql-request @apollo/client urql stripe openai nodemailer @sendgrid/mail twilio kafkajs amqplib nats'],
  [{ 'data-access': 0.5, service: 0.3 }, '@tanstack/react-query @tanstack/vue-query swr'],
  [{ 'data-access': 0.4, configuration: 0.2 }, 'node:fs node:fs/promises'],
  [{ utility: 0.6 }, 'pino winston debug loglevel bunyan'],
  [{ configuration: 1 }, 'vite webpack rollup esbuild tsup eslint typescript-eslint @eslint/* @typescript-eslint/* @vitejs/* @tailwindcss/* tailwindcss postcss autoprefixer prettier dotenv envalid drizzle-kit @next/* @nestjs/config vitest/config @playwright/test/config rolldown'],
  [{ configuration: 0.4 }, 'node:child_process node:url'],
  [{ test: 1 }, 'vitest jest @jest/globals mocha chai sinon supertest @testing-library/* @playwright/test playwright cypress puppeteer msw nock ava tap node:test @faker-js/faker @nestjs/testing @vue/test-utils jsdom light-my-request'],
];

const INJECTED_DATA: [RegExp | null, Hint][] = [[/^(TypeOrm|Mongoose)Module$/, { entry: 0.5, configuration: 0.3 }], [null, { 'data-access': 1 }]];

/** For packages in which the imported names decide. `null`: any other name. */
const BY_NAME = new Map<string, [RegExp | null, Hint][]>(Object.entries({
  '@nestjs/common': [
    [/^(Controller|Get|Post|Put|Patch|Delete|All|UseGuards|UseInterceptors|UsePipes|CanActivate|NestInterceptor|NestMiddleware|PipeTransform|ExceptionFilter|Catch)$/, { endpoint: 1 }],
    [/^Module$/, { entry: 1 }],
    [/^Injectable$/, { service: 0.5 }],
  ],
  '@nestjs/core': [[/^NestFactory$/, { entry: 1 }]],
  '@angular/core': [
    [/^(Component|Directive|Pipe|Input|Output)$/, { view: 1 }],
    [/^NgModule$/, { entry: 1 }],
    [/^Injectable$/, { service: 0.6 }],
  ],
  '@angular/common/http': [[null, { 'data-access': 0.8 }]],
  '@nestjs/typeorm': INJECTED_DATA,
  '@nestjs/mongoose': INJECTED_DATA,
  next: [[/^NextApi/, { endpoint: 1 }], [null, { configuration: 0.5, view: 0.3 }]],
}));

const REACT = new Set(['react', 'preact/hooks', '@preact/signals']);

const byPackage = new Map(HINTS.flatMap(([hint, names]) => names.split(' ').map((name) => [name, hint] as const)));

/**
 * `mayHideJsx`: the ending of the file does not rule out JSX. A `.ts` file cannot contain JSX, so
 * React in such a file means a hook or a context, which is logic. JSX itself counts in the
 * signal `structure` and not here.
 */
export function packageHint(specifier: string, symbols: string[], mayHideJsx: boolean): Hint {
  if (REACT.has(specifier)) return mayHideJsx ? { view: 0.7, service: 0.3 } : { service: 0.7, view: 0.3 };
  const named = BY_NAME.get(specifier);
  if (named) return named.find(([pattern]) => pattern === null || symbols.some((name) => pattern.test(name)))?.[1] ?? {};
  return lookUp(byPackage, specifier) ?? {};
}

/** `pg/lib/client` is found as `pg`, and `@mui/material` as `@mui/*`. The longest name wins. */
function lookUp<T>(table: Map<string, T>, specifier: string): T | undefined {
  const parts = specifier.split('/');
  for (let length = parts.length; length > 0; length -= 1) {
    const name = parts.slice(0, length).join('/');
    const value = table.get(name) ?? (length < parts.length ? table.get(`${name}/*`) : undefined);
    if (value !== undefined) return value;
  }
  return undefined;
}

export interface KnownSystem {
  /** With `/` after the colon, so that no file can have the same ID. */
  id: string;
  name: string;
  kind: Exclude<ComponentKind, 'module'>;
}

const system = (kind: KnownSystem['kind'], id: string, name: string, packages: string) =>
  packages.split(' ').map((p) => [p, { id: `component:/${id}`, name, kind }] as const);

/** Packages that connect to one clear system. An ORM such as `typeorm` does not say which database it uses. */
const SYSTEMS = new Map<string, KnownSystem>([
  ...system('data-source', 'postgresql', 'PostgreSQL', 'pg pg-promise postgres'),
  ...system('data-source', 'mysql', 'MySQL', 'mysql mysql2'),
  ...system('data-source', 'mongodb', 'MongoDB', 'mongodb mongoose @nestjs/mongoose'),
  ...system('data-source', 'sqlite', 'SQLite', 'sqlite3 better-sqlite3'),
  ...system('data-source', 'redis', 'Redis', 'redis ioredis'),
  ...system('data-source', 'elasticsearch', 'Elasticsearch', '@elastic/elasticsearch'),
  ...system('external-system', 'supabase', 'Supabase', '@supabase/supabase-js'),
  ...system('external-system', 'firebase', 'Firebase', 'firebase firebase-admin'),
  ...system('external-system', 'aws', 'Amazon Web Services', '@aws-sdk/* aws-sdk'),
  ...system('external-system', 'google-cloud', 'Google Cloud', '@google-cloud/*'),
  ...system('external-system', 'stripe', 'Stripe', 'stripe'),
  ...system('external-system', 'openai', 'OpenAI', 'openai'),
  ...system('external-system', 'email', 'Email service', 'nodemailer @sendgrid/mail'),
  ...system('external-system', 'twilio', 'Twilio', 'twilio'),
  ...system('external-system', 'kafka', 'Kafka', 'kafkajs'),
  ...system('external-system', 'rabbitmq', 'RabbitMQ', 'amqplib'),
]);

export const knownSystem = (name: string): KnownSystem | undefined => lookUp(SYSTEMS, name);
