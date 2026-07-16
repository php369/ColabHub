import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { authenticate, authorize } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { User } from '../models/User';
import { StorageService } from '../services/storageService';
import { audit } from '../services/auditService';
import { logger } from '../utils/logger';

const router: Router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });

/**
 * GET /api/users
 * Get user information based on role and permissions
 */
router.get('/', authenticate, asyncHandler(async (req: Request, res: Response) => {
    const userRole = req.user!.role;
    const userId = req.user!.id;

    try {
        if (userRole === 'admin' || userRole === 'coordinator') {
            // Admin and coordinators can see all users
            const users = await User.find({})
                .select('-googleId -__v')
                .sort({ createdAt: -1 });

            res.json({
                success: true,
                data: {
                    users,
                    count: users.length,
                    userRole,
                },
            });
        } else {
            // Regular users can only see their own information
            const user = await User.findById(userId)
                .select('-googleId -__v');

            if (!user) {
                return res.status(404).json({
                    success: false,
                    error: {
                        code: 'USER_NOT_FOUND',
                        message: 'User not found',
                        timestamp: new Date().toISOString(),
                    },
                });
            }

            res.json({
                success: true,
                data: {
                    user,
                    userRole,
                },
            });
        }
    } catch (error) {
        logger.error('Error retrieving users:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'USERS_FETCH_ERROR',
                message: 'Failed to retrieve user information',
                timestamp: new Date().toISOString(),
            },
        });
    }
}));

// Eligibility endpoint removed - authorization now based on User model fields (role, isCoordinator)

/**
 * GET /api/users/profile
 * Get current user's profile
 */
router.get('/profile', authenticate, asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.id;

    try {
        const user = await User.findById(userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                error: {
                    code: 'USER_NOT_FOUND',
                    message: 'User not found',
                },
            });
        }

        res.json({
            success: true,
            data: {
                _id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                department: user.department,
                studentId: user.studentId,
                facultyId: user.facultyId,
                isCoordinator: user.isCoordinator,
                lastSeen: user.lastSeen,
                createdAt: user.createdAt,
            },
        });

    } catch (error) {
        logger.error('Error fetching profile:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'PROFILE_FETCH_FAILED',
                message: 'Failed to fetch profile information',
            },
        });
    }
}));

// Profile and avatar endpoints removed - profile and avatar fields no longer exist in User model

/**
 * PATCH /api/users/me
 * Update current user's profile
 */
router.patch('/me', authenticate, asyncHandler(async (req: Request, res: Response) => {
    // View-only (D11) is a zero-write role — including its own profile
    // fields, which don't semantically apply to it (department/designation/
    // studentId/facultyId belong to the roles it observes, not itself).
    if (req.user!.role === 'view-only') {
        return res.status(403).json({
            success: false,
            error: { code: 'VIEW_ONLY_READ_ONLY', message: 'View-only accounts cannot modify profile data' },
        });
    }
    const userId = req.user!.id;
    const { 
        name, 
        firstName, 
        lastName, 
        initial, 
        designation, 
        dateOfJoining, 
        mobileNumber, 
        specialisation, 
        departmentOther, 
        specialisationOther,
        studentId,
        facultyId,
        department,
        gender,
        cabinLocation
    } = req.body;
    let updates: any = {};

    // Validate and add name to updates if provided
    if (name !== undefined) {
        updates.name = name.trim();
    }

    if (firstName !== undefined) updates.firstName = firstName.trim();
    if (lastName !== undefined) updates.lastName = lastName.trim();
    if (initial !== undefined) updates.initial = initial;
    if (designation !== undefined) updates.designation = designation;
    if (dateOfJoining !== undefined) updates.dateOfJoining = dateOfJoining;
    if (mobileNumber !== undefined) updates.mobileNumber = mobileNumber.trim();
    if (specialisation !== undefined) updates.specialisation = specialisation.trim();
    if (departmentOther !== undefined) updates.departmentOther = departmentOther.trim();
    if (specialisationOther !== undefined) updates.specialisationOther = specialisationOther.trim();
    if (studentId !== undefined) updates.studentId = studentId.trim();
    if (facultyId !== undefined) updates.facultyId = facultyId.trim();
    if (department !== undefined) updates.department = department.trim();
    if (gender !== undefined) updates.gender = gender;
    // P4 (item 18): faculty cabin/office location, editable from onboarding and the faculty meetings page
    if (cabinLocation !== undefined) updates.cabinLocation = cabinLocation.trim();

    if (Object.keys(updates).length === 0) {
        return res.status(400).json({
            success: false,
            error: {
                code: 'VALIDATION_ERROR',
                message: 'No valid fields to update',
            },
        });
    }

    try {
        const user = await User.findByIdAndUpdate(
            userId,
            { $set: updates },
            { new: true, runValidators: true }
        ).select('-googleId -__v');

        if (!user) {
            return res.status(404).json({
                success: false,
                error: {
                    code: 'USER_NOT_FOUND',
                    message: 'User not found',
                },
            });
        }

        logger.info(`Profile updated for user: ${user.email}`, updates);

        res.json({
            success: true,
            data: {
                message: 'Profile updated successfully',
                user: {
                    _id: user._id,
                    name: user.name,
                    firstName: user.firstName,
                    lastName: user.lastName,
                    email: user.email,
                    role: user.role,
                    department: user.department,
                    studentId: user.studentId,
                    facultyId: user.facultyId,
                    isCoordinator: user.isCoordinator,
                    initial: user.initial,
                    designation: user.designation,
                    dateOfJoining: user.dateOfJoining,
                    mobileNumber: user.mobileNumber,
                    specialisation: user.specialisation,
                    gender: user.gender,
                    cabinLocation: user.cabinLocation,
                    signatureUrl: user.signatureUrl,
                }
            },
        });

    } catch (error) {
        logger.error('Error updating profile:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'PROFILE_UPDATE_FAILED',
                message: 'Failed to update profile',
            },
        });
    }
}));

/**
 * POST /api/users/me/signature
 * Faculty digital signature image, reused on every MoM approval (P4, item 28).
 */
router.post('/me/signature', authenticate, authorize('faculty', 'coordinator'), upload.single('file'), asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) {
        return res.status(400).json({ success: false, error: { code: 'FILE_REQUIRED', message: 'A signature image is required' } });
    }
    if (!/^image\/(png|jpeg)$/.test(req.file.mimetype)) {
        return res.status(400).json({ success: false, error: { code: 'INVALID_FILE_TYPE', message: 'Signature must be a PNG or JPEG image' } });
    }

    const uploadResult = await StorageService.uploadFile(req.file.buffer, req.file.originalname, 'signatures', req.file.mimetype);
    const user = await User.findByIdAndUpdate(req.user!.id, { $set: { signatureUrl: uploadResult.url } }, { new: true }).select('-googleId -__v');

    await audit({ req, action: 'user.signature-upload', entity: 'User', entityId: req.user!.id });

    res.json({ success: true, data: { signatureUrl: user?.signatureUrl }, message: 'Signature uploaded successfully' });
}));

/**
 * PUT /api/users/name
 * Update user's display name
 */
router.put('/name', authenticate, asyncHandler(async (req: Request, res: Response) => {
    if (req.user!.role === 'view-only') {
        return res.status(403).json({
            success: false,
            error: { code: 'VIEW_ONLY_READ_ONLY', message: 'View-only accounts cannot modify profile data' },
        });
    }
    const userId = req.user!.id;
    const { name } = req.body;

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
        return res.status(400).json({
            success: false,
            error: {
                code: 'VALIDATION_ERROR',
                message: 'Valid name is required',
            },
        });
    }

    // Validate name format (only letters, spaces, and common punctuation)
    const nameRegex = /^[a-zA-Z\s.'-]+$/;
    if (!nameRegex.test(name.trim())) {
        return res.status(400).json({
            success: false,
            error: {
                code: 'VALIDATION_ERROR',
                message: 'Name can only contain letters, spaces, and common punctuation (. \' -)',
            },
        });
    }

    // Validate name length
    if (name.trim().length < 2 || name.trim().length > 100) {
        return res.status(400).json({
            success: false,
            error: {
                code: 'VALIDATION_ERROR',
                message: 'Name must be between 2 and 100 characters',
            },
        });
    }

    try {
        const user = await User.findById(userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                error: {
                    code: 'USER_NOT_FOUND',
                    message: 'User not found',
                },
            });
        }

        const oldName = user.name;
        user.name = name.trim();
        await user.save();

        logger.info(`Name updated for user: ${user.email} (${oldName} -> ${user.name})`);

        res.json({
            success: true,
            data: {
                message: 'Name updated successfully',
                name: user.name,
            },
        });

    } catch (error) {
        logger.error('Error updating name:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'NAME_UPDATE_FAILED',
                message: 'Failed to update name',
            },
        });
    }
}));

/**
 * GET /api/users/dashboard-data
 * Get comprehensive dashboard data for current user (students)
 * Includes: user info, group info, project assignment, faculty info
 */
router.get('/dashboard-data', authenticate, asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const userRole = req.user!.role;

    try {
        const user = await User.findById(userId).select('-googleId -__v');

        if (!user) {
            return res.status(404).json({
                success: false,
                error: {
                    code: 'USER_NOT_FOUND',
                    message: 'User not found',
                    timestamp: new Date().toISOString(),
                },
            });
        }

        let dashboardData: any = {
            user: {
                _id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                department: user.department,
                studentId: user.studentId,
                facultyId: user.facultyId,
                isCoordinator: user.isCoordinator,
                cabinLocation: user.cabinLocation,
            }
        };

        // For students, group/project/faculty/windows resolve per-track via
        // Enrollment (P1) — a student can hold more than one active enrollment
        // at once (D3), so P9A.4 builds one summary per track instead of
        // flattening to a single group.
        if (userRole === 'student') {
            const { getStudentDashboardTracks } = await import('../services/studentDashboardService');
            dashboardData.tracks = await getStudentDashboardTracks(new mongoose.Types.ObjectId(userId));

            // Recent-applications panel stays flat (spans all tracks, not track-scoped).
            const { getApplicationsForUser } = await import('../services/applicationService');
            const applications = await getApplicationsForUser(new mongoose.Types.ObjectId(userId));
            dashboardData.applications = applications;
            dashboardData.studentStatus = {
                applicationsCount: applications.length,
                approvedApplications: applications.filter((app: any) => app.status === 'approved').length,
            };
        }

        res.json({
            success: true,
            data: dashboardData,
        });

    } catch (error) {
        logger.error('Error fetching dashboard data:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'DASHBOARD_FETCH_FAILED',
                message: 'Failed to fetch dashboard data',
                timestamp: new Date().toISOString(),
            },
        });
    }
}));

/**
 * GET /api/users/faculty-dashboard
 * Read-only action-queue aggregate for the faculty home page (P9A.5, item 20):
 * supervised groups/projects per track, pending applications, pending MoM
 * approvals, grading progress per DOM component, panel duties, upcoming
 * meetings, pending reschedule/meeting requests. 1-2 queries worth of network
 * round trips from the client's perspective, not N fan-out calls.
 */
router.get('/faculty-dashboard', authenticate, authorize('faculty', 'coordinator'), asyncHandler(async (req: Request, res: Response) => {
    try {
        const { getFacultyDashboard } = await import('../services/facultyDashboardService');
        const data = await getFacultyDashboard(new mongoose.Types.ObjectId(req.user!.id));
        res.json({ success: true, data });
    } catch (error) {
        logger.error('Error fetching faculty dashboard data:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'FACULTY_DASHBOARD_FETCH_FAILED',
                message: 'Failed to fetch faculty dashboard data',
                timestamp: new Date().toISOString(),
            },
        });
    }
}));

export default router;
