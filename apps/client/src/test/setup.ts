import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { axiosInstance } from '@/plugins/axios';

// Node's Request refuses relative URLs, so give fetch() the URL itself.
Object.assign((axiosInstance.defaults.env ??= {}), { Request: null });

// Vitest globals are off, so Testing Library cannot register this itself.
afterEach(cleanup);
