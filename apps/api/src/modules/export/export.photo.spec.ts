import { NotFoundException } from '@nestjs/common';
import { ExportService, isOwnAvatarUrl } from './export.service';
import { InMemoryFirestore } from '../firebase/in-memory-firestore';

const BUCKET = 'https://firebasestorage.googleapis.com/v0/b/demo-bucket.appspot.com/o/';
const own = (uid: string, file: string) => `${BUCKET}${encodeURIComponent(`avatars/${uid}/${file}`)}?alt=media&token=t`;
const SAVED = own('u1', 'cv-1.jpg');
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);

function makeService(photoURL: string | null = SAVED) {
  const cvService = {
    findByIdOrThrow: jest.fn(async (id: string, uid: string) => {
      if (id !== 'cv1' || uid !== 'u1') throw new NotFoundException('CV not found');
      return { id: 'cv1', userId: 'u1', styling: { showPhoto: true }, personalInfo: { photoURL } };
    }),
  };
  const usersService = { incrementUsage: jest.fn() };
  const service = new ExportService(
    { firestore: new InMemoryFirestore() } as any,
    cvService as any,
    {} as any,
    usersService as any,
    { assertNewConsumption: jest.fn() } as any,
  );
  return { service, cvService, usersService };
}

describe('isOwnAvatarUrl', () => {
  it('accepts only Storage download URLs under the user’s own avatars folder', () => {
    expect(isOwnAvatarUrl(own('u1', 'cv-2.jpg'), 'u1')).toBe(true);
    expect(isOwnAvatarUrl(own('u2', 'cv-2.jpg'), 'u1')).toBe(false);
    expect(isOwnAvatarUrl(`${BUCKET}${encodeURIComponent('avatars/u1/../u2/x.jpg')}`, 'u1')).toBe(false);
    expect(isOwnAvatarUrl(`${BUCKET}${encodeURIComponent('cvs/u1/x.jpg')}`, 'u1')).toBe(false);
    expect(isOwnAvatarUrl('not a url', 'u1')).toBe(false);
  });
});

describe('ExportService.cvPhotoDataUriFor', () => {
  let fetchSpy: jest.SpyInstance;
  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(
      async () => new Response(JPEG, { status: 200, headers: { 'content-type': 'image/jpeg' } }),
    );
  });
  afterEach(() => fetchSpy.mockRestore());

  it('returns the saved photo as a data: URI and counts no export', async () => {
    const { service, usersService } = makeService();
    const res = await service.cvPhotoDataUriFor('cv1', 'u1', undefined);
    expect(res.dataUri).toBe(`data:image/jpeg;base64,${JPEG.toString('base64')}`);
    expect(usersService.incrementUsage).not.toHaveBeenCalled();
  });

  it('accepts an unsaved photo from the user’s own folder', async () => {
    const { service } = makeService();
    const res = await service.cvPhotoDataUriFor('cv1', 'u1', own('u1', 'cv-new.jpg'));
    expect(res.dataUri).toMatch(/^data:image\/jpeg;base64,/);
  });

  it('refuses another user’s file without fetching it', async () => {
    const { service } = makeService();
    const res = await service.cvPhotoDataUriFor('cv1', 'u1', own('u2', 'x.jpg'));
    expect(res.dataUri).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('returns null when the CV has no photo or the fetch fails', async () => {
    expect((await makeService(null).service.cvPhotoDataUriFor('cv1', 'u1', undefined)).dataUri).toBeNull();
    fetchSpy.mockImplementation(async () => new Response('no', { status: 403, headers: { 'content-type': 'text/plain' } }));
    expect((await makeService().service.cvPhotoDataUriFor('cv1', 'u1', undefined)).dataUri).toBeNull();
  });

  it('checks ownership of the CV', async () => {
    const { service } = makeService();
    await expect(service.cvPhotoDataUriFor('cv1', 'someone-else', undefined)).rejects.toBeInstanceOf(NotFoundException);
  });
});
