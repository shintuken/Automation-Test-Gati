export const V2_BASE_URL = process.env.GATI_V2_BASE_URL?.trim() || 'https://h5.itbee-gitlab.com';

export const V2_ROUTES = {
  home: '/',
  games: '/games',
  topup: '/top-up',
  news: '/news',
  introduce: '/gioi-thieu',
  terms: '/dieu-khoan-su-dung',
  privacy: '/chinh-sach-bao-mat',
} as const;

export const V2_TEXT = {
  titlePattern: /Gati/i,
  loginGate: 'Đăng nhập để chơi trò chơi này.',
  hotline: '19006600',
  email: 'hotrofptgames@fpt.com',
} as const;
