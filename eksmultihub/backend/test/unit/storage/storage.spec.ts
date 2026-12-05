import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as http from 'http';
import { Test } from '@nestjs/testing';
import { env } from '../../../src/config/env';
import { contentDisposition, isBlockedExtension, isMediaMime, mustDownload, resolveMime, validateFile } from '../../../src/common/storage/file-rules';
import { LocalStorageService } from '../../../src/common/storage/local-storage.service';
import { CloudinaryStorageService } from '../../../src/common/storage/cloudinary-storage.service';
import { S3StorageService } from '../../../src/common/storage/s3-storage.service';
import { FileAccessService } from '../../../src/common/storage/file-access.service';
import { FileUrlService } from '../../../src/common/storage/file-url.service';
import { FilesController } from '../../../src/common/storage/files.controller';
import { FileCleanupConsumer } from '../../../src/common/storage/file-cleanup.consumer';
import { StorageService } from '../../../src/common/storage/storage.service';
import { PrismaService } from '../../../src/common/prisma/prisma.service';
import { createFakePrisma } from '../../helpers/fake-prisma';

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'mh-uploads-'));
(env as any).localUploadPath = ROOT;
afterAll(() => fs.rmSync(ROOT, { recursive: true, force: true }));

/* ───────────────────────── rules ───────────────────────── */
describe('file rules', () => {
  it('trusts the extension for Office/PDF files browsers report as octet-stream', () => {
    expect(resolveMime('deck.pptx', 'application/octet-stream')).toContain('presentationml');
    expect(resolveMime('a.pdf')).toBe('application/pdf');
  });
  it('blocks Windows executables but allows documents', () => {
    expect(isBlockedExtension('setup.exe')).toBe(true);
    expect(isBlockedExtension('slides.pptx')).toBe(false);
  });
  it('forces download for types that could run in the API origin', () => {
    for (const n of ['x.html', 'x.SVG', 'x.js', 'x.xml']) expect(mustDownload(n)).toBe(true);
    expect(mustDownload('x.pdf')).toBe(false);
  });
  it('only images and video count as Cloudinary-compatible media', () => {
    expect(isMediaMime('video/mp4')).toBe(true);
    expect(isMediaMime('application/pdf')).toBe(false);
  });
  it('builds a header-safe Content-Disposition', () => {
    const h = contentDisposition('attachment', 'a"b\r\nSet-Cookie: x=1.pdf');
    expect(h).not.toMatch(/[\r\n]/);
  });
  it('validateFile enforces category, extension, MIME agreement, emptiness and size', () => {
    expect(validateFile('IMAGE', 'a.png', 'image/png', 10)).toBeNull();
    expect(validateFile('IMAGE', 'a.pdf', 'application/pdf', 10)).toMatch(/images/);
    expect(validateFile('IMAGE', 'evil.png', 'text/html', 10)).toMatch(/images/); // lying MIME
    expect(validateFile('VIDEO', 'a.mp4', 'video/mp4', 10)).toBeNull();
    expect(validateFile('VIDEO', 'a.pdf', 'application/pdf', 10)).toMatch(/video/i);
    expect(validateFile('RESOURCE', 'notes.pdf', 'application/pdf', 10)).toBeNull();
    expect(validateFile('RESOURCE', 'run.exe', 'application/x-msdownload', 10)).toMatch(/Executable/);
    expect(validateFile('RESOURCE', 'a', 'application/pdf', 10)).toMatch(/extension/);
    expect(validateFile('RESOURCE', 'a.pdf', 'application/pdf', 0)).toMatch(/empty/);
    expect(validateFile('IMAGE', 'big.png', 'image/png', 11 * 1024 * 1024)).toMatch(/too large/);
  });
});

/* ───────────────────────── local adapter ───────────────────────── */
describe('LocalStorageService', () => {
  const local = new LocalStorageService();
  it('stores under <root>/<folder>/<yyyy>/<mm>/<uuid>.<ext> with tight permissions and deletes safely', async () => {
    const src = path.join(ROOT, 'src.pptx');
    fs.writeFileSync(src, 'deck');
    const r = await local.uploadFromPath({ path: src, originalName: 'My Deck.PPTX', mimeType: 'application/x', size: 4 }, 'resources');
    expect(r.publicId).toMatch(/^resources\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.pptx$/);
    const abs = path.join(ROOT, r.publicId);
    expect((fs.statSync(abs).mode & 0o777).toString(8)).toBe('640');
    expect((fs.statSync(path.dirname(abs)).mode & 0o777).toString(8)).toBe('750');
    await local.deleteFile(r.publicId);
    expect(fs.existsSync(abs)).toBe(false);
  });
  it('never deletes outside the upload root', async () => {
    const victim = path.join(os.tmpdir(), 'mh-victim.txt');
    fs.writeFileSync(victim, 'keep me');
    await local.deleteFile(`../${path.basename(victim)}`);
    expect(fs.existsSync(victim)).toBe(true);
    fs.unlinkSync(victim);
  });
});

describe('Cloudinary accepts only images + video', () => {
  it('rejects a PDF before touching the network', async () => {
    const c = new CloudinaryStorageService();
    expect(c.acceptsAnyFile).toBe(false);
    await expect(c.uploadFromPath({ path: '/nope', originalName: 'a.pdf', mimeType: 'application/pdf', size: 1 }, 'x')).rejects.toThrow(/only accepts images and video/);
  });
});

/* ───────────────────────── signed access tokens ───────────────────────── */
describe('FileAccessService (signed URLs)', () => {
  const a = new FileAccessService();
  it('verifies a fresh token for its own asset only', () => {
    const t = a.sign('asset-1', 60);
    expect(a.verify('asset-1', t)).toBe(true);
    expect(a.verify('asset-2', t)).toBe(false); // bound to ONE asset
  });
  it('rejects expired, tampered and missing tokens', () => {
    const t = a.sign('asset-1', 60, Date.now() - 120_000);
    expect(a.verify('asset-1', t)).toBe(false);
    const [exp, sig] = a.sign('asset-1', 60).split('.');
    expect(a.verify('asset-1', `${Number(exp) + 9999}.${sig}`)).toBe(false); // extended expiry
    expect(a.verify('asset-1', `${exp}.${sig.slice(0, -2)}xx`)).toBe(false);
    expect(a.verify('asset-1', undefined)).toBe(false);
    expect(a.verify('asset-1', 'garbage')).toBe(false);
  });
});

describe('FileUrlService', () => {
  const svc = new FileUrlService(new FileAccessService());
  it('public assets get a stable, token-free URL', () => {
    expect(svc.urlFor({ id: 'a1', isPublic: true })).toBe('/api/files/a1');
  });
  it('private assets get a signed, expiring URL; downloads add download=1', () => {
    expect(svc.urlFor({ id: 'a1', isPublic: false })).toMatch(/^\/api\/files\/a1\?t=\d+\.[\w-]+$/);
    expect(svc.urlFor({ id: 'a1', isPublic: false }, { download: true })).toMatch(/&download=1$/);
  });
});

/* ───────────────────────── StorageService (registry + provider rules) ───────────────────────── */
describe('StorageService', () => {
  const fakeAdapter = (accepts = true) => ({
    acceptsAnyFile: accepts,
    uploadFile: jest.fn(async (_b: Buffer, name: string, folder: string) => ({ url: `/x/${folder}/${name}`, publicId: `${folder}/2026/11/uuid-${name}`, storage: 'LOCAL_FILE' as const })),
    uploadFromPath: jest.fn(async (src: any, folder: string) => ({ url: `/x/${folder}/${src.originalName}`, publicId: `${folder}/2026/11/uuid-${src.originalName}`, storage: 'LOCAL_FILE' as const })),
    deleteFile: jest.fn(async () => undefined),
  });
  const build = (adapter: any) => {
    const prisma = createFakePrisma();
    const redis: any = { get: async () => null, setex: async () => undefined, del: async () => undefined };
    const svc = new StorageService(prisma, redis, adapter, adapter, adapter);
    (svc as any).getActiveAdapter = async () => adapter;
    (svc as any).getActiveStrategyName = async () => 'local';
    return { svc, prisma };
  };

  it('saves into the category folder and records FileAsset + file.uploaded atomically', async () => {
    const adapter = fakeAdapter();
    const { svc, prisma } = build(adapter);
    const asset = await svc.save({ file: { path: '/tmp/x', originalName: 'lesson.mp4', mimeType: 'video/mp4', size: 5000 }, category: 'VIDEO', purpose: 'LESSON_VIDEO', ownerId: 'u1', entityType: 'Lesson', entityId: 'l1' });
    expect(adapter.uploadFromPath.mock.calls[0][1]).toBe('videos');
    expect(asset).toMatchObject({ originalName: 'lesson.mp4', category: 'VIDEO', purpose: 'LESSON_VIDEO', provider: 'LOCAL_FILE', isPublic: false, status: 'ACTIVE', ownerId: 'u1', entityType: 'Lesson' });
    expect(Number(asset.sizeBytes)).toBe(5000);
    expect(prisma.db.outboxEvent[0]).toMatchObject({ topic: 'file.uploaded', payload: expect.objectContaining({ assetId: asset.id, provider: 'local' }) });
  });

  it('uses images/, documents/, resources/ for the other categories', async () => {
    const adapter = fakeAdapter();
    const { svc } = build(adapter);
    await svc.save({ file: { buffer: Buffer.from('x'), originalName: 'a.png', mimeType: 'image/png', size: 1 }, category: 'IMAGE', purpose: 'AVATAR', isPublic: true });
    await svc.save({ file: { path: '/t', originalName: 'c.pdf', mimeType: 'application/pdf', size: 1 }, category: 'DOCUMENT', purpose: 'CERTIFICATE' });
    await svc.save({ file: { path: '/t', originalName: 'r.pptx', mimeType: 'application/octet-stream', size: 1 }, category: 'RESOURCE', purpose: 'COURSE_RESOURCE' });
    expect(adapter.uploadFile.mock.calls[0][2]).toBe('images');
    expect(adapter.uploadFromPath.mock.calls.map((c: any[]) => c[1])).toEqual(['documents', 'resources']);
  });

  it('rejects invalid files before any provider call', async () => {
    const adapter = fakeAdapter();
    const { svc } = build(adapter);
    await expect(svc.save({ file: { buffer: Buffer.from('x'), originalName: 'x.pdf', mimeType: 'application/pdf', size: 1 }, category: 'IMAGE', purpose: 'AVATAR' })).rejects.toThrow(/images/);
    await expect(svc.save({ file: { path: '/t', originalName: 'run.exe', mimeType: 'application/x', size: 1 }, category: 'RESOURCE', purpose: 'COURSE_RESOURCE' })).rejects.toThrow(/Executable/);
    expect(adapter.uploadFromPath).not.toHaveBeenCalled();
    expect(adapter.uploadFile).not.toHaveBeenCalled();
  });

  it('Cloudinary active: documents are refused with a clear message, video/images pass — all before upload', async () => {
    const adapter = fakeAdapter(false);
    const { svc } = build(adapter);
    await expect(svc.save({ file: { path: '/t', originalName: 'a.docx', mimeType: 'application/msword', size: 1 }, category: 'RESOURCE', purpose: 'COURSE_RESOURCE' })).rejects.toThrow(/Cloudinary storage only accepts images and videos/);
    expect(adapter.uploadFromPath).not.toHaveBeenCalled();
    await svc.save({ file: { path: '/t', originalName: 'a.mp4', mimeType: 'video/mp4', size: 1 }, category: 'VIDEO', purpose: 'LESSON_VIDEO' });
    expect(adapter.uploadFromPath).toHaveBeenCalledTimes(1);
  });

  it('keeps storage and database consistent: if the metadata row fails, the uploaded object is deleted', async () => {
    const adapter = fakeAdapter();
    const { svc, prisma } = build(adapter);
    prisma.$transaction = async () => { throw new Error('db down'); };
    await expect(svc.save({ file: { path: '/t', originalName: 'a.mp4', mimeType: 'video/mp4', size: 1 }, category: 'VIDEO', purpose: 'LESSON_VIDEO' })).rejects.toThrow('db down');
    expect(adapter.deleteFile).toHaveBeenCalledWith(expect.stringContaining('uuid-a.mp4'), 'video/mp4');
  });

  it('requestDeletion marks DELETE_PENDING and emits file.deletion.requested (idempotent, ignores unknown/already-pending)', async () => {
    const { svc, prisma } = build(fakeAdapter());
    const a = await svc.save({ file: { path: '/t', originalName: 'a.mp4', mimeType: 'video/mp4', size: 1 }, category: 'VIDEO', purpose: 'LESSON_VIDEO' });
    await svc.requestDeletion(a.id);
    await svc.requestDeletion(a.id);
    await svc.requestDeletion('nope');
    await svc.requestDeletion(null);
    expect(prisma.db.fileAsset[0].status).toBe('DELETE_PENDING');
    expect(prisma.db.outboxEvent.filter((e: any) => e.topic === 'file.deletion.requested')).toHaveLength(1);
  });

  it('setProvider refuses an unconfigured provider (naming the missing env vars) and announces a real change as an event', async () => {
    const { svc, prisma } = build(fakeAdapter());
    await expect(svc.setProvider('s3', 'admin-1')).rejects.toThrow(/AWS_ACCESS_KEY_ID/);
    await expect(svc.setProvider('cloudinary', 'admin-1')).rejects.toThrow(/CLOUDINARY_CLOUD_NAME/);
    (svc as any).providerStatus = async () => ({ active: 'local', providers: [{ id: 'local', label: 'Local', configured: true, missing: [] }, { id: 's3', label: 'S3', configured: true, missing: [] }] });
    await svc.setProvider('s3', 'admin-1');
    expect(prisma.db.outboxEvent.find((e: any) => e.topic === 'storage.provider.changed').payload).toEqual({ previous: 'local', current: 's3', changedBy: 'admin-1' });
    expect(prisma.db.storageConfig[0].strategy).toBe('s3');
  });
});

/* ───────────────────────── event-driven deletion ───────────────────────── */
describe('FileCleanupConsumer', () => {
  const setup = () => {
    const prisma = createFakePrisma();
    const adapters = { LOCAL_FILE: { deleteFile: jest.fn(async () => undefined) }, S3_FILE: { deleteFile: jest.fn(async () => undefined) } } as any;
    const storage: any = { adapterFor: (p: string) => adapters[p] };
    const bus: any = { subscribe: jest.fn() };
    return { prisma, adapters, consumer: new FileCleanupConsumer(bus, prisma, storage), bus };
  };
  const seed = (prisma: any, over: any = {}) => prisma.fileAsset.create({ data: { id: 'a1', provider: 'S3_FILE', fileKey: 'videos/k.mp4', mimeType: 'video/mp4', status: 'DELETE_PENDING', ...over } });

  it('subscribes to file.deletion.requested under its catalog consumer name', () => {
    const { bus, consumer } = setup();
    consumer.onModuleInit();
    expect(bus.subscribe).toHaveBeenCalledWith('file.deletion.requested', expect.any(Function), { consumer: 'file-cleanup-consumer' });
  });
  it('deletes from the provider the file ACTUALLY lives on, marks DELETED and emits file.deleted', async () => {
    const { prisma, adapters, consumer } = setup();
    await seed(prisma);
    await consumer.handle('a1');
    expect(adapters.S3_FILE.deleteFile).toHaveBeenCalledWith('videos/k.mp4', 'video/mp4');
    expect(adapters.LOCAL_FILE.deleteFile).not.toHaveBeenCalled();
    expect(prisma.db.fileAsset[0]).toMatchObject({ status: 'DELETED' });
    expect(prisma.db.outboxEvent.some((e: any) => e.topic === 'file.deleted')).toBe(true);
  });
  it('a provider failure THROWS (so the event is retried) and leaves the asset DELETE_PENDING', async () => {
    const { prisma, adapters, consumer } = setup();
    await seed(prisma);
    adapters.S3_FILE.deleteFile.mockRejectedValueOnce(new Error('S3 unavailable'));
    await expect(consumer.handle('a1')).rejects.toThrow('S3 unavailable');
    expect(prisma.db.fileAsset[0].status).toBe('DELETE_PENDING');
    await consumer.handle('a1'); // retry succeeds
    expect(prisma.db.fileAsset[0].status).toBe('DELETED');
  });
  it('is idempotent for already-deleted or unknown assets', async () => {
    const { prisma, adapters, consumer } = setup();
    await seed(prisma, { status: 'DELETED' });
    await consumer.handle('a1');
    await consumer.handle('missing');
    expect(adapters.S3_FILE.deleteFile).not.toHaveBeenCalled();
  });
});

/* ───────────────────────── GET /api/files/:id — real HTTP ───────────────────────── */
describe('FilesController (authorised file serving)', () => {
  let app: any;
  let port: number;
  let prisma: any;
  const access = new FileAccessService();
  const get = (p: string, headers: any = {}) => new Promise<http.IncomingMessage & { body: string }>((resolve) => {
    http.get({ port, path: p, headers }, (res) => { let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => resolve(Object.assign(res, { body: b }))); });
  });
  const asset = (over: any) => prisma.fileAsset.create({ data: { provider: 'LOCAL_FILE', status: 'ACTIVE', isPublic: false, mimeType: 'application/pdf', ...over } });

  beforeAll(async () => {
    fs.mkdirSync(path.join(ROOT, 'resources'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'resources', 'doc.pdf'), '%PDF-1.4 hello');
    fs.writeFileSync(path.join(ROOT, 'resources', 'page.html'), '<script>alert(1)</script>');
    fs.writeFileSync(path.join(ROOT, 'resources', 'clip.mp4'), Buffer.alloc(1000, 1));
    prisma = createFakePrisma();
    const s3: any = { presignedGetUrl: jest.fn(async (key: string, o: any) => `https://bucket.s3.example/${key}?sig=1&attachment=${!!o.download}`) };
    const mod = await Test.createTestingModule({
      controllers: [FilesController],
      providers: [{ provide: PrismaService, useValue: prisma }, { provide: S3StorageService, useValue: s3 }, FileAccessService],
    }).compile();
    app = mod.createNestApplication();
    await app.listen(0);
    port = (app.getHttpServer().address() as any).port;
    await asset({ id: 'pdf', fileKey: 'resources/doc.pdf', originalName: 'My Notes.pdf' });
    await asset({ id: 'html', fileKey: 'resources/page.html', originalName: 'page.html', mimeType: 'text/html' });
    await asset({ id: 'vid', fileKey: 'resources/clip.mp4', originalName: 'clip.mp4', mimeType: 'video/mp4' });
    await asset({ id: 'pub', fileKey: 'resources/doc.pdf', originalName: 'public.pdf', isPublic: true });
    await asset({ id: 'evil', fileKey: '../../etc/passwd', originalName: 'x.pdf' });
    await asset({ id: 'gone', fileKey: 'resources/doc.pdf', originalName: 'gone.pdf', status: 'DELETED' });
    await asset({ id: 's3a', provider: 'S3_FILE', fileKey: 'videos/k.mp4', originalName: 'k.mp4', mimeType: 'video/mp4' });
    await asset({ id: 'cld', provider: 'CLOUDINARY_FILE', fileKey: 'p', url: 'https://res.cloudinary.com/x/video/upload/v1/a.mp4', originalName: 'a.mp4', mimeType: 'video/mp4' });
  });
  afterAll(async () => app.close());

  it('private file WITHOUT a token → 403; with a valid token → inline, hardened headers', async () => {
    expect((await get('/api/files/pdf')).statusCode).toBe(403);
    const r = await get(`/api/files/pdf?t=${access.sign('pdf', 60)}`);
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain('%PDF');
    expect(r.headers['content-disposition']).toMatch(/^inline/);
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-frame-options']).toBeUndefined();
    expect(r.headers['cache-control']).toContain('no-store');
  });
  it('expired, foreign and forged tokens → 403', async () => {
    expect((await get(`/api/files/pdf?t=${access.sign('pdf', 60, Date.now() - 120_000)}`)).statusCode).toBe(403);
    expect((await get(`/api/files/pdf?t=${access.sign('vid', 60)}`)).statusCode).toBe(403);
    expect((await get('/api/files/pdf?t=999999999999.forged')).statusCode).toBe(403);
  });
  it('public assets need no token and are cacheable', async () => {
    const r = await get('/api/files/pub');
    expect(r.statusCode).toBe(200);
    expect(r.headers['cache-control']).toContain('public');
  });
  it('?download=1 forces Save-As using the name stored in the DATABASE (not anything from the URL)', async () => {
    const r = await get(`/api/files/pdf?t=${access.sign('pdf', 60)}&download=1&filename=evil.exe`);
    expect(r.headers['content-disposition']).toMatch(/^attachment; filename="My Notes\.pdf"/);
  });
  it('HTML is ALWAYS an attachment (stored-XSS defence)', async () => {
    const r = await get(`/api/files/html?t=${access.sign('html', 60)}`);
    expect(r.headers['content-disposition']).toMatch(/^attachment/);
  });
  it('supports HTTP Range for video seeking', async () => {
    const r = await get(`/api/files/vid?t=${access.sign('vid', 60)}`, { Range: 'bytes=100-199' });
    expect(r.statusCode).toBe(206);
    expect(r.headers['content-range']).toBe('bytes 100-199/1000');
  });
  it('a key that escapes the upload root → 404 (path traversal impossible)', async () => {
    expect((await get(`/api/files/evil?t=${access.sign('evil', 60)}`)).statusCode).toBe(404);
  });
  it('deleted / unknown assets → 404', async () => {
    expect((await get(`/api/files/gone?t=${access.sign('gone', 60)}`)).statusCode).toBe(404);
    expect((await get('/api/files/nope')).statusCode).toBe(404);
  });
  it('S3 assets redirect to a short-lived presigned URL; Cloudinary to the optimised CDN URL', async () => {
    const s = await get(`/api/files/s3a?t=${access.sign('s3a', 60)}`);
    expect(s.statusCode).toBe(302);
    expect(s.headers.location).toContain('https://bucket.s3.example/videos/k.mp4');
    const c = await get(`/api/files/cld?t=${access.sign('cld', 60)}`);
    expect(c.statusCode).toBe(302);
    expect(c.headers.location).toContain('/upload/f_auto,q_auto/');
    const d = await get(`/api/files/cld?t=${access.sign('cld', 60)}&download=1`);
    expect(d.headers.location).toContain('/upload/fl_attachment/');
  });
});
