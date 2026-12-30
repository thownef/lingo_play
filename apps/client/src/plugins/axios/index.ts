import axios from 'axios';
import { attachAccessToken, axiosConfig } from './request.config';
import { rejectWithApiError, requireBody } from './response.config';

export const axiosInstance = axios.create(axiosConfig);

// Synchronous, so that the token is that of the user who made the call.
axiosInstance.interceptors.request.use(attachAccessToken, null, {
  synchronous: true,
});
axiosInstance.interceptors.response.use(requireBody, rejectWithApiError);
