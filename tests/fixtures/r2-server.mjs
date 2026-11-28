import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function startTestStorage() {
  const folder = await mkdtemp(join(tmpdir(), 'biosfera-e2e-r2-'));
  const keyFile = join(folder, 'key.pem');
  const certFile = join(folder, 'cert.pem');
  const gitOpenSSL = process.env.ProgramFiles && join(process.env.ProgramFiles, 'Git', 'usr', 'bin', 'openssl.exe');
  const openssl = process.env.OPENSSL_BIN || (gitOpenSSL && existsSync(gitOpenSSL) ? gitOpenSSL : 'openssl');
  let server;
  try {
    const certificate = spawnSync(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes',
      '-keyout', keyFile, '-out', certFile, '-days', '1',
      '-subj', '/CN=Biosfera E2E', '-addext', 'subjectAltName=IP:127.0.0.1']);
    if (certificate.status !== 0) throw new Error('Os testes de upload exigem OpenSSL com suporte a -addext. Configure OPENSSL_BIN se necessário.');

    const objects = new Map();
    const prefix = '/biosfera-e2e/';
    server = createServer({ key: await readFile(keyFile), cert: await readFile(certFile) }, async (request, response) => {
      const { pathname } = new URL(request.url, 'https://127.0.0.1');
      if (!pathname.startsWith(prefix)) return response.writeHead(404).end();
      const key = pathname.slice(prefix.length);
      if (request.method === 'PUT') {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        objects.set(key, { body: Buffer.concat(chunks), type: request.headers['content-type'] });
        return response.writeHead(200).end();
      }
      if (request.method === 'DELETE') {
        objects.delete(key);
        return response.writeHead(204).end();
      }
      const object = objects.get(key);
      if (!object || !['GET', 'HEAD'].includes(request.method)) return response.writeHead(404).end();
      response.writeHead(200, { 'content-type': object.type, 'content-length': object.body.length });
      response.end(request.method === 'HEAD' ? undefined : object.body);
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const endpoint = `https://127.0.0.1:${server.address().port}`;
    return {
      env: {
        NODE_EXTRA_CA_CERTS: certFile, R2_ACCOUNT_ID: '', R2_ACCESS_KEY_ID: 'e2e-local',
        R2_SECRET_ACCESS_KEY: 'e2e-local-placeholder', R2_BUCKET_NAME: 'biosfera-e2e',
        R2_ENDPOINT: endpoint, R2_PUBLIC_URL: endpoint + prefix.slice(0, -1),
      },
      async close() {
        server.close();
        server.closeAllConnections();
        await rm(folder, { recursive: true, force: true });
      },
    };
  } catch (error) {
    server?.close();
    await rm(folder, { recursive: true, force: true });
    throw error;
  }
}
