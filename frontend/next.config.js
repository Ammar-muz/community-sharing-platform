module.exports = {
  async redirects() {
    return [
      {
        source: '/dashbord',
        destination: '/dashboard',
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: '/backend/:path*',
        destination: 'http://localhost:5000/:path*',
      },
    ];
  },
};
