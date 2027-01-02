import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { hasAccess } from '../services/access.js';
import { resolveDept, runInDept } from '../services/dept.js';

export const protect = async (req, res, next) => {
  try {
    let token;

    // Check for token in headers
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Not authorized to access this route',
      });
    }

    try {
      // Verify token
      const decoded = jwt.verify(token, process.env.JWT_SECRET);

      // Get user from token
      req.user = await User.findById(decoded.id);

      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: 'User not found',
        });
      }

      // Everything after this point works inside the user's department (an admin may pick one with X-Dept)
      req.dept = resolveDept(req.user, req.headers['x-dept']);
      runInDept(req.dept, () => next());
    } catch (error) {
      return res.status(401).json({
        success: false,
        message: 'Not authorized to access this route',
      });
    }
  } catch (error) {
    next(error);
  }
};

// Middleware to check user roles
export const authorize = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `User role '${req.user.role}' is not authorized to access this route`,
      });
    }
    next();
  };
};

// Middleware: admin, or a teacher who was given one of these areas (see services/access.js)
export const requireAccess = (...areas) => {
  return (req, res, next) => {
    if (!areas.some((a) => hasAccess(req.user, a))) {
      return res.status(403).json({
        success: false,
        message: 'You do not have access to this part of the portal',
      });
    }
    next();
  };
};
