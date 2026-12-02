/**
 * 由匿名参与者 JSON 生成学习效果报告。
 * 用法：node scripts/learning-report.mjs [输入.json] [输出.md]
 * 默认读取 ../docs/qa/learning-participants.sample.json，写入 ../docs/qa/learning-validation-report.md。
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const inputPath = resolve(
  root,
  process.argv[2] ?? '../docs/qa/learning-participants.sample.json'
);
const outputPath = resolve(
  root,
  process.argv[3] ?? '../docs/qa/learning-validation-report.md'
);

const data = JSON.parse(readFileSync(inputPath, 'utf8'));
const records = Array.isArray(data.records) ? data.records : [];

const server = await createServer({
  root,
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { buildValidationReport } = await server.ssrLoadModule('/src/app/validation.ts');
  const report = buildValidationReport({
    title: data.title ?? '学习效果验证报告',
    date: data.date ?? new Date().toISOString().slice(0, 10),
    // 未显式声明真人数据时按合成样本处理，避免误对外宣称学习有效。
    synthetic: data.synthetic !== false,
    records,
    note: data.note,
  });
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, report, 'utf8');
  console.log(`报告已生成：${outputPath}`);
  console.log(`样本量：${records.length}`);
} finally {
  await server.close();
}
