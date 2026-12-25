const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const PASSWORD_SALT_ROUNDS = 12;
const ACCESS_TOKEN_TTL = '15m';

function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

async function hashPassword(password) {
  return bcrypt.hash(password, PASSWORD_SALT_ROUNDS);
}

async function comparePassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash);
}

function createAccessToken(user, secret) {
  return jwt.sign(
    {
      sub: String(user._id),
      role: user.role,
      email: user.email,
      name: user.name
    },
    secret,
    { expiresIn: ACCESS_TOKEN_TTL }
  );
}

function verifyAccessToken(token, secret) {
  return jwt.verify(token, secret);
}

function toPublicUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt
  };
}

module.exports = {
  comparePassword,
  createAccessToken,
  hashPassword,
  normalizeEmail,
  toPublicUser,
  verifyAccessToken
};
