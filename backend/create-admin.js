// Create Admin Account Script
require('dotenv').config();
const bcrypt = require('bcryptjs');

function getAdminSeedCredentials(env = process.env) {
  const email = env.ADMIN_SEED_EMAIL?.trim();
  const password = env.ADMIN_SEED_PASSWORD;

  const missing = [];
  if (!email) missing.push('ADMIN_SEED_EMAIL');
  if (!password) missing.push('ADMIN_SEED_PASSWORD');

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}. Set ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD before running this script.`
    );
  }

  if (password.length < 8) {
    throw new Error('ADMIN_SEED_PASSWORD must be at least 8 characters long.');
  }

  return { email, password };
}

async function createAdminAccount() {
  let prisma;
  try {
    const { email, password } = getAdminSeedCredentials();
    const role = 'admin';

    const { PrismaClient } = require('@prisma/client');
    prisma = new PrismaClient();

    // Check if user already exists
    const existing = await prisma.user.findUnique({
      where: { email }
    });

    if (existing) {
      console.log('❌ User with this email already exists!');
      console.log('   Use UPDATE instead:');
      console.log(`   UPDATE users SET role = 'admin' WHERE email = '${email}';`);
      process.exit(1);
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 12);

    // Create admin user
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        role,
        isActive: true,
        profile: {
          create: {
            fullName: 'Administrator',
          }
        }
      },
      include: {
        profile: true
      }
    });

    console.log('✅ Admin account created successfully!');
    console.log('');
    console.log('📧 Email:', email);
    console.log('👤 Role:', role);
    console.log('🆔 User ID:', user.id.toString());
    console.log('');
    console.log('🔐 You can now login at: http://localhost:5000/api/auth/login');

  } catch (error) {
    console.error('❌ Error creating admin account:', error.message || error);
    process.exit(1);
  } finally {
    if (prisma) {
      await prisma.$disconnect();
    }
  }
}

if (require.main === module) {
  createAdminAccount();
}

module.exports = { getAdminSeedCredentials, createAdminAccount };
