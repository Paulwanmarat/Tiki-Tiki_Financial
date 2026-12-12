import express from 'express';
import multer from 'multer';
import { v2 as cloudinary } from 'cloudinary';
import { getDb } from '../services/db';
import { getConfiguredOwnerEmail, resolveEffectiveRole } from './auth';

const router = express.Router();

const PROFILE_RETURNING_FIELDS = 'id, email, username, email_verified, avatar_url, COALESCE(role, \'user\') as role';

export function formatProfileUser(row: any, ownerEmail: string = getConfiguredOwnerEmail()) {
  if (!row) return row;
  return {
    id: row.id,
    email: row.email,
    username: row.username ?? null,
    email_verified: Boolean(row.email_verified),
    avatar_url: row.avatar_url ?? null,
    role: resolveEffectiveRole(row, ownerEmail),
  };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only images are allowed'));
    }
  }
});

if (process.env.CLOUDINARY_URL) {
  cloudinary.config();
}

router.get('/', async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const db = getDb();
    const result = await db.query(
      `SELECT ${PROFILE_RETURNING_FIELDS} FROM users WHERE id = $1`,
      [userId]
    );
    const user = result.rows[0];

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({ user: formatProfileUser(user) });
  } catch (error) {
    console.error('Get Profile Error:', error);
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

router.put('/', async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const { username } = req.body;

    if (username !== undefined) {
      if (username !== null) {
        if (typeof username !== 'string') {
          return res.status(400).json({ error: 'Username must be a string' });
        }
        const trimmed = username.trim();
        if (trimmed.length < 3 || trimmed.length > 20) {
          return res.status(400).json({ error: 'Username must be between 3 and 20 characters' });
        }
        if (!/^[a-zA-Z0-9_]+$/.test(trimmed)) {
          return res.status(400).json({ error: 'Username can only contain letters, numbers, and underscores' });
        }

        const db = getDb();
        const duplicateCheck = await db.query(
          'SELECT id FROM users WHERE LOWER(username) = LOWER($1) AND id != $2',
          [trimmed, userId]
        );
        if (duplicateCheck.rows.length > 0) {
          return res.status(409).json({ error: 'Username is already taken' });
        }
        
        const result = await db.query(
          `UPDATE users SET username = $1, "updatedAt" = CURRENT_TIMESTAMP WHERE id = $2 RETURNING ${PROFILE_RETURNING_FIELDS}`,
          [trimmed, userId]
        );
        return res.json({ user: formatProfileUser(result.rows[0]), message: 'Profile updated successfully' });
      } else {
        // Allow setting username to null
        const db = getDb();
        const result = await db.query(
          `UPDATE users SET username = NULL, "updatedAt" = CURRENT_TIMESTAMP WHERE id = $1 RETURNING ${PROFILE_RETURNING_FIELDS}`,
          [userId]
        );
        return res.json({ user: formatProfileUser(result.rows[0]), message: 'Profile updated successfully' });
      }
    }

    res.status(400).json({ error: 'No fields to update' });
  } catch (error) {
    console.error('Update Profile Error:', error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

router.post('/avatar', (req, res, next) => {
  upload.single('image')(req, res, (err: any) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Image size exceeds the 5MB limit' });
      }
      return res.status(400).json({ error: err.message || 'Failed to process image' });
    }
    next();
  });
}, async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    if (!req.file) {
      return res.status(400).json({ error: 'No image uploaded' });
    }

    if (!process.env.CLOUDINARY_URL) {
      return res.status(500).json({ error: 'Cloudinary is not configured on the server' });
    }

    const uploadToCloudinary = (buffer: Buffer): Promise<any> => {
      return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { folder: 'spr-app-avatars' },
          (error, result) => {
            if (error) reject(error);
            else resolve(result);
          }
        );
        stream.end(buffer);
      });
    };

    const result = await uploadToCloudinary(req.file.buffer);
    const avatarUrl = result.secure_url;

    const db = getDb();
    const updateResult = await db.query(
      `UPDATE users SET avatar_url = $1, "updatedAt" = CURRENT_TIMESTAMP WHERE id = $2 RETURNING ${PROFILE_RETURNING_FIELDS}`,
      [avatarUrl, userId]
    );

    res.json({ message: 'Profile picture updated', user: formatProfileUser(updateResult.rows[0]) });
  } catch (error: any) {
    console.error('Avatar Upload Error:', error);
    res.status(500).json({ error: 'Failed to upload profile picture' });
  }
});

router.delete('/avatar', async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const db = getDb();
    const result = await db.query(
      `UPDATE users SET avatar_url = NULL, "updatedAt" = CURRENT_TIMESTAMP WHERE id = $1 RETURNING ${PROFILE_RETURNING_FIELDS}`,
      [userId]
    );

    res.json({ message: 'Profile picture removed', user: formatProfileUser(result.rows[0]) });
  } catch (error) {
    console.error('Avatar Remove Error:', error);
    res.status(500).json({ error: 'Failed to remove profile picture' });
  }
});

// DELETE /api/profile (Account Deletion & Personal Data Erasure)
router.delete('/', async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const db = getDb();
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      // Explicitly purge all associated user data to prevent foreign key constraint blocks
      await client.query('DELETE FROM transactions WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM goals WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM settings WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM ai_history WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM feedback WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM users WHERE id = $1', [userId]);
      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }

    res.json({ message: 'Account and all associated personal data deleted successfully' });
  } catch (error) {
    console.error('Delete Account Error:', error);
    res.status(500).json({ error: 'Failed to delete account' });
  }
});

export default router;
