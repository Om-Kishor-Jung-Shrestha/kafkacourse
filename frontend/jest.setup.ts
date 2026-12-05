import '@testing-library/jest-dom';

// Upload previews use object URLs. jsdom has none, and in the jest-fixed-jsdom (integration) project Node's own
// URL.createObjectURL exists but throws for jsdom File objects — so ALWAYS replace it, never "only if missing".
URL.createObjectURL = jest.fn(() => 'blob:jest-preview');
URL.revokeObjectURL = jest.fn();
