import { adminAuth, auth } from './firebase';
import { broadcastRealtimeMutation } from './realtime';
import { syncServerClock } from './wall-clock';

const PUBLIC_NAMES = [
  'sendPasswordReset',
  'confirmEmailVerification',
  'getPublicQr',
  'submitClaim',
  'publicSupport/config',
  'publicSupport/session',
  'publicSupport/availability',
  'publicSupport/triage',
  'publicSupport/submit',
  'publicSupport/status',
];
const ADMIN_PUBLIC_NAMES = ['adminPasswordLogin'];

const MUTATION_NAMES = new Set([
  'ensureUser',
  'updateProfile',
  'updateLanguage',
  'updateProfileImage',
  'updateProductImage',
  'createStickerRequest',
  'requestAccess',
  'recordSale',
  'activateQr',
  'deleteQr',
  'deleteQrs',
  'deleteQrGroup',
  'updateSaleAmount',
  'returnSale',
  'startPayment',
  'completeSandboxPayment',
  'upgradeStickerRequestToPhysical',
  'markNotificationRead',
  'deleteNotification',
  'clearNotifications',
  'generateQrs',
  'updateStickerRequest',
  'deleteStickerRequest',
  'setStickerPricing',
  'setUserAccess',
  'resolveAccessRequest',
  'revokeUserAccess',
  'setUserStatus',
  'sendNotification',
  'clearAiChat',
  'aiChat',
  'aiBusinessAssistant',
  'clearShopChat',
  'deleteAiMessage',
  'startSupportChat',
  'sendSupportMessage',
  'deleteSupportMessage',
  'editSupportMessage',
  'adminOpenSupport',
  'adminSendSupportMessage',
  'adminDeleteSupportMessage',
  'adminEditSupportMessage',
  'adminResolveSupport',
  'submitClaim',
  'updateClaimStatus',
  'saveAppointmentSchedule',
  'resolveSupportRequest',
  'reviewSupportRequestRisk',
  'resetDemoData',
]);

function toError(error, fallbackMessage = 'Please try again.') {
  const message = error?.message || fallbackMessage;
  const wrapped = new Error(message);
  wrapped.code = error?.code || 'unknown';
  wrapped.status = error?.status;
  return wrapped;
}

let seedPromise = null;

function ensureSeed() {
  if (!seedPromise) {
    seedPromise = import('./demo/seed.js')
      .then(({ ensureSeeded }) => ensureSeeded())
      .catch(error => {
        seedPromise = null;
        throw error;
      });
  }
  return seedPromise;
}

function client(authClient, publicNames = []) {
  async function call(name, data = {}, { timeoutMs } = {}) {
    const needsAuth = !publicNames.includes(name);
    const user = authClient.currentUser;
    if (needsAuth && !user) {
      const error = new Error('Please sign in first.');
      error.code = 'unauthenticated';
      throw error;
    }
    const identity = user
      ? { uid: user.uid, email: user.email || '', emailVerified: Boolean(user.emailVerified) }
      : null;
    try {
      await ensureSeed();
      const { handleApi } = await import('./demo/backend.js');
      const payload = await handleApi(name, data, { identity, timeoutMs });
      if (payload && typeof payload === 'object' && payload.serverTime) {
        syncServerClock(payload.serverTime);
      }
      if (MUTATION_NAMES.has(name)) broadcastRealtimeMutation(name);
      return payload;
    } catch (error) {
      throw toError(error);
    }
  }

  async function fetchSupportImageBlob(imageId) {
    const user = authClient.currentUser;
    if (!user) {
      const error = new Error('Please sign in first.');
      error.code = 'unauthenticated';
      throw error;
    }
    const { image } = await call('getSupportImage', { imageId });
    const dataUrl = image?.dataUrl || image?.url || '';
    if (!dataUrl.startsWith('data:')) {
      const error = new Error('Unable to load image.');
      error.code = 'not-found';
      throw error;
    }
    const response = await fetch(dataUrl);
    return response.blob();
  }

  // The demo has no streaming server. The deterministic local assistant produces
  // the whole answer at once, so the adapter replays it in small chunks using the
  // same callback contract as the production SSE stream.
  async function streamBusinessAssistant(data = {}, { onPhase, onDelta } = {}) {
    const timer = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
    onPhase?.({ phase: 'thinking' });
    await timer(80);
    const result = await call('aiBusinessAssistant', data);
    onPhase?.({ phase: 'writing' });
    const text = String(result?.answer || '');
    for (let index = 0; index < text.length; index += 32) {
      onDelta?.(text.slice(index, index + 32));
      await timer(8);
    }
    return result;
  }

  return {
    sendVerificationEmail: () => call('sendVerificationEmail'),
    confirmEmailVerification: token => call('confirmEmailVerification', { token }),
    sendPasswordReset: email => call('sendPasswordReset', { email }),
    ensureUser: () => call('ensureUser'),
    updateProfile: data => call('updateProfile', data),
    updateLanguage: language => call('updateLanguage', { language }),
    updateProfileImage: data => call('updateProfileImage', data),
    dashboard: (data = {}) => call('getDashboard', data),
    dashboardSummary: (data = {}) => call('dashboardSummary', data),
    analyticsReport: (query = {}) => call('analytics/report', query),
    analyticsCustomers: (query = {}) => call('analytics/customers', query),
    analyticsWarranties: (query = {}) => call('analytics/warranties', query),
    analyticsSales: (query = {}) => call('analytics/sales', query),
    analyticsSalesExport: (query = {}) => call('analytics/salesExport', query),
    analyticsExportData: (query = {}) => call('analytics/exportData', query),
    updateProductImage: data => call('updateProductImage', data),
    createRequest: data => call('createStickerRequest', data),
    requestAccess: data => call('requestAccess', data),
    getQr: code => call('getQr', { code }),
    getPublicQr: code => call('getPublicQr', { code }),
    recordSale: data => call('recordSale', data),
    activateQr: data => call('activateQr', data),
    deleteQr: code => call('deleteQr', { code }),
    deleteQrs: codes => call('deleteQrs', { codes }),
    deleteQrGroup: groupId => call('deleteQrGroup', { groupId }),
    updateSaleAmount: data => call('updateSaleAmount', data),
    returnSale: data => call('returnSale', data),
    startPayment: data => call('startPayment', data),
    startStickerPayment: data => call('startPayment', { ...data, kind: 'sticker_request' }),
    upgradeStickerRequest: requestId => call('upgradeStickerRequestToPhysical', { requestId }),
    getSandboxPayment: paymentId => call('getSandboxPayment', { paymentId }),
    completeSandboxPayment: data => call('completeSandboxPayment', data),
    markNotificationRead: notificationId => call('markNotificationRead', { notificationId }),
    deleteNotification: notificationId => call('deleteNotification', { notificationId }),
    clearNotifications: () => call('clearNotifications'),
    adminPasswordLogin: data => call('adminPasswordLogin', data),
    adminSummary: () => call('adminSummary'),
    generateQrs: requestId => call('generateQrs', { requestId }),
    updateStickerRequest: data => call('updateStickerRequest', data),
    deleteStickerRequest: requestId => call('deleteStickerRequest', { requestId }),
    setStickerPricing: data => call('setStickerPricing', data),
    setUserAccess: data => call('setUserAccess', data),
    resolveAccessRequest: data => call('resolveAccessRequest', data),
    revokeUserAccess: uid => call('revokeUserAccess', { uid }),
    setUserStatus: data => call('setUserStatus', data),
    sendNotification: data => call('sendNotification', data),

    getAiChat: () => call('getAiChat'),
    clearAiChat: () => call('clearAiChat'),
    aiChat: message => call('aiChat', { message }),
    deleteAiMessage: messageId => call('deleteAiMessage', { messageId }),
    getAiInsights: () => call('getAiInsights'),
    aiBusinessAssistant: data => call('aiBusinessAssistant', data),
    aiBusinessAssistantStream: (data, options) => streamBusinessAssistant(data, options),
    aiBusinessReportPage: data => call('aiBusinessReportPage', data),
    getShopChat: () => call('getShopChat'),
    clearShopChat: () => call('clearShopChat'),
    businessInsights: query => call('businessInsights', query),
    businessReport: data => call('businessReport', data),
    productRankings: query => call('productRankings', query),
    productPerformance: query => call('productPerformance', query),

    getSupportThread: () => call('getSupportThread'),
    startSupportChat: (data = {}) => call('startSupportChat', data),
    sendSupportMessage: data => call('sendSupportMessage', data),
    deleteSupportMessage: messageId => call('deleteSupportMessage', { messageId }),
    editSupportMessage: (messageId, message) => call('editSupportMessage', { messageId, message }),
    getSupportImage: imageId => call('getSupportImage', { imageId }),
    fetchSupportImageBlob,

    getClaims: () => call('getClaims'),
    getClaim: claimId => call('getClaim', { claimId }),
    submitClaim: data => call('submitClaim', data),
    updateClaimStatus: data => call('updateClaimStatus', data),

    appointmentSchedule: () => call('appointmentSchedule'),
    saveAppointmentSchedule: data => call('saveAppointmentSchedule', data),
    supportSummary: () => call('supportSummary'),
    supportRequests: (query = {}) => call('supportRequests', query),
    supportRequest: id => call('supportRequest', { id }),
    resolveSupportRequest: id => call('resolveSupportRequest', { id }),
    supportRequestRisk: id => call('supportRequestRisk', { id }),
    reviewSupportRequestRisk: (id, data) => call('reviewSupportRequestRisk', { id, ...data }),

    // Public (customer-facing) QR support and date-only appointments.
    publicSupportConfig: () => call('publicSupport/config'),
    publicSupportSession: data => call('publicSupport/session', data),
    publicSupportAvailability: data => call('publicSupport/availability', data),
    publicSupportTriage: data => call('publicSupport/triage', data),
    publicSupportSubmit: data => call('publicSupport/submit', data),
    publicSupportStatus: receipt => call('publicSupport/status', { receipt }),

    adminSupportQueue: () => call('adminSupportQueue'),
    adminOpenSupport: (data = {}) => call('adminOpenSupport', data),
    adminSendSupportMessage: data => call('adminSendSupportMessage', data),
    adminGetSupportMessages: threadId => call('adminGetSupportMessages', { threadId }),
    adminDeleteSupportMessage: messageId => call('adminDeleteSupportMessage', { messageId }),
    adminEditSupportMessage: (messageId, message) => call('adminEditSupportMessage', { messageId, message }),
    adminResolveSupport: data => call('adminResolveSupport', data),
  };
}

export const api = client(auth, PUBLIC_NAMES);
export const adminApi = client(adminAuth, ADMIN_PUBLIC_NAMES);
