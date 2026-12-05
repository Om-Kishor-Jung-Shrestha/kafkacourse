import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { UploadField } from '../components/upload-field';

const png = (name = 'a.png', bytes = 10) => new File([new Uint8Array(bytes)], name, { type: 'image/png' });
const fileInput = (c: HTMLElement) => c.querySelector('input[type="file"]') as HTMLInputElement;
const pick = (c: HTMLElement, f: File) => fireEvent.change(fileInput(c), { target: { files: [f] } });
const setup = (props: Partial<React.ComponentProps<typeof UploadField>> = {}) => {
  const onUpload = jest.fn().mockResolvedValue(undefined);
  const view = render(<UploadField kind="image" label="Thumbnail" accept="image/png" maxBytes={1024} onUpload={onUpload} {...props} />);
  return { onUpload, ...view };
};

describe('UploadField', () => {
  it('rejects a wrong file type without uploading', async () => {
    const { container, onUpload } = setup();
    pick(container, new File(['x'], 'a.gif', { type: 'image/gif' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a PNG, JPEG or WEBP image.');
    expect(onUpload).not.toHaveBeenCalled();
  });
  it('rejects a file over the size limit, naming both sizes', async () => {
    const { container, onUpload } = setup();
    pick(container, png('big.png', 2048));
    expect(await screen.findByRole('alert')).toHaveTextContent(/2 KB.*limit is 1 KB/);
    expect(onUpload).not.toHaveBeenCalled();
  });
  it('uploads a valid file immediately with a progress callback', async () => {
    const { container, onUpload } = setup();
    const f = png();
    pick(container, f);
    await waitFor(() => expect(onUpload).toHaveBeenCalledWith(f, expect.any(Function)));
  });
  it('shows the error and offers Retry when the upload fails', async () => {
    const onUpload = jest.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(undefined);
    const { container } = setup({ onUpload });
    pick(container, png());
    expect(await screen.findByRole('alert')).toHaveTextContent('boom');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(2));
  });
  it('previews a STAGED (blob:) image and lets the creator remove it before the draft exists', () => {
    const onRemove = jest.fn().mockResolvedValue(undefined);
    const { container } = setup({ current: { url: 'blob:staged', name: 'a.png' }, onRemove });
    expect(container.querySelector('img')).toHaveAttribute('src', 'blob:staged');
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(onRemove).toHaveBeenCalled();
  });
});
