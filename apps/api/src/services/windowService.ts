import { Window } from '../models/Window';
import { logger } from '../utils/logger';
import mongoose from 'mongoose';

/**
 * Service to manage window operations and status updates
 */
export class WindowService {
  /**
   * Update isActive status for all windows based on current time
   * This should be called periodically to keep the database in sync
   */
  static async updateWindowStatuses(): Promise<{ updated: number }> {
    try {
      const now = new Date();

      // Update windows that should be active but aren't marked as active
      const activateResult = await Window.updateMany(
        {
          startDate: { $lte: now },
          endDate: { $gte: now },
          isActive: false
        },
        { isActive: true }
      );

      // Update windows that should be inactive but are marked as active
      const deactivateResult = await Window.updateMany(
        {
          $or: [
            { endDate: { $lt: now } },
            { startDate: { $gt: now } }
          ],
          isActive: true
        },
        { isActive: false }
      );

      const totalUpdated = activateResult.modifiedCount + deactivateResult.modifiedCount;

      if (totalUpdated > 0) {
        logger.info(`Updated ${totalUpdated} window statuses (${activateResult.modifiedCount} activated, ${deactivateResult.modifiedCount} deactivated)`);
      }

      return { updated: totalUpdated };
    } catch (error) {
      logger.error('Error updating window statuses:', error);
      throw error;
    }
  }

  /**
   * Delete all ended windows (windows that have passed their end date)
   * @returns Number of deleted windows
   */
  static async deleteEndedWindows(): Promise<{ deleted: number }> {
    try {
      logger.info('Starting deleteEndedWindows process...');

      // First update all window statuses to ensure accuracy
      const updateResult = await this.updateWindowStatuses();
      logger.info(`Updated ${updateResult.updated} window statuses before deletion`);

      const now = new Date();

      // Only delete windows that have ended (past their end date)
      // This excludes upcoming windows which are also inactive but haven't started yet
      const endedWindowsQuery = { endDate: { $lt: now } };

      // Get count of ended windows before deletion
      const endedCount = await Window.countDocuments(endedWindowsQuery);
      logger.info(`Found ${endedCount} ended windows to delete`);

      if (endedCount === 0) {
        logger.info('No ended windows to delete');
        return { deleted: 0 };
      }

      // Delete all ended windows
      const result = await Window.deleteMany(endedWindowsQuery);

      logger.info(`Successfully deleted ${result.deletedCount} ended windows`);

      return { deleted: result.deletedCount };
    } catch (error) {
      logger.error('Error deleting ended windows:', error);
      logger.error('Error details:', {
        name: (error as Error).name,
        message: (error as Error).message,
        stack: (error as Error).stack
      });
      throw error;
    }
  }

  /**
   * Get count of ended windows (windows that have passed their end date)
   */
  static async getEndedWindowsCount(): Promise<number> {
    try {
      // First update statuses
      await this.updateWindowStatuses();

      const now = new Date();
      return await Window.countDocuments({ endDate: { $lt: now } });
    } catch (error) {
      logger.error('Error getting ended windows count:', error);
      throw error;
    }
  }

  /**
   * Check if a specific window is active for a track (and optionally one DOM component)
   */
  static async isWindowActive(
    windowType: string,
    trackId: string | mongoose.Types.ObjectId,
    componentKey?: string
  ): Promise<boolean> {
    try {
      await this.updateWindowStatuses();

      const query: any = {
        windowType,
        trackId,
        isActive: true
      };

      if (componentKey) {
        query.componentKey = componentKey;
      }

      const window = await Window.findOne(query);
      return !!window;
    } catch (error) {
      logger.error('Error checking window status:', error);
      return false;
    }
  }

  /**
   * Check whether a window of this type has ever opened for a track — true from
   * its startDate onward, including after it closes. Unlike isWindowActive(),
   * this does NOT flip back to false once endDate passes: it answers "has this
   * phase of the term begun" rather than "is it happening right now", which is
   * what gates features (e.g. meeting scheduling) that must stay available for
   * the rest of the term once the application phase has started.
   */
  static async hasWindowOpened(
    windowType: string,
    trackId: string | mongoose.Types.ObjectId,
    componentKey?: string
  ): Promise<boolean> {
    try {
      const query: any = {
        windowType,
        trackId,
        startDate: { $lte: new Date() },
      };

      if (componentKey) {
        query.componentKey = componentKey;
      }

      const window = await Window.findOne(query);
      return !!window;
    } catch (error) {
      logger.error('Error checking window opened status:', error);
      return false;
    }
  }

  /**
   * Create a new window
   */
  static async createWindow(windowData: {
    windowType: string;
    termId: string | mongoose.Types.ObjectId;
    trackId: string | mongoose.Types.ObjectId;
    componentKey?: string;
    startDate: Date;
    endDate: Date;
    createdBy: mongoose.Types.ObjectId;
  }) {
    try {
      const window = new Window(windowData);
      await window.save();
      return window;
    } catch (error) {
      logger.error('Error creating window:', error);
      throw error;
    }
  }

  /**
   * Update a window
   */
  static async updateWindow(windowId: string, updateData: any) {
    try {
      const window = await Window.findByIdAndUpdate(windowId, updateData, { new: true });
      return window;
    } catch (error) {
      logger.error('Error updating window:', error);
      throw error;
    }
  }

  /**
   * Delete a specific window by ID
   */
  static async deleteWindow(windowId: string) {
    try {
      const window = await Window.findByIdAndDelete(windowId);
      if (window) {
        logger.info(`Deleted window: ${window.windowType} - track ${window.trackId} (${windowId})`);
      }
      return window;
    } catch (error) {
      logger.error('Error deleting window:', error);
      throw error;
    }
  }

  /**
   * Delete multiple windows by IDs
   */
  static async deleteWindows(windowIds: string[]) {
    try {
      const result = await Window.deleteMany({ _id: { $in: windowIds } });
      logger.info(`Bulk deleted ${result.deletedCount} windows`);
      return result;
    } catch (error) {
      logger.error('Error bulk deleting windows:', error);
      throw error;
    }
  }


  /**
   * Get windows by track
   */
  static async getWindowsByTrack(trackId: string | mongoose.Types.ObjectId) {
    try {
      await this.updateWindowStatuses();
      return await Window.find({ trackId }).sort({ startDate: -1 });
    } catch (error) {
      logger.error('Error getting windows by track:', error);
      throw error;
    }
  }

  /**
   * Get active window for a specific type and track
   */
  static async getActiveWindow(
    windowType: string,
    trackId: string | mongoose.Types.ObjectId,
    componentKey?: string
  ) {
    try {
      await this.updateWindowStatuses();

      const query: any = {
        windowType,
        trackId,
        isActive: true
      };

      if (componentKey) {
        query.componentKey = componentKey;
      }

      return await Window.findOne(query);
    } catch (error) {
      logger.error('Error getting active window:', error);
      throw error;
    }
  }

  /**
   * Get upcoming windows
   */
  static async getUpcomingWindows(trackId?: string, limit?: number) {
    try {
      const now = new Date();
      const query: any = {
        startDate: { $gt: now }
      };

      if (trackId) {
        query.trackId = trackId;
      }

      let windowsQuery = Window.find(query).sort({ startDate: 1 });

      if (limit) {
        windowsQuery = windowsQuery.limit(limit);
      }

      return await windowsQuery;
    } catch (error) {
      logger.error('Error getting upcoming windows:', error);
      throw error;
    }
  }
}

// Export individual functions for backward compatibility. Must be .bind()'d:
// these method bodies call `this.updateWindowStatuses()` internally, and a
// bare `WindowService.foo` reference loses that binding — calling it as a
// plain function throws "Cannot read properties of undefined" (caught and
// swallowed by some methods' own try/catch, silently making every window
// look closed; re-thrown as a 500 by others, e.g. GET /windows?trackId=).
// Found and fixed in P5 while wiring the report pipeline's window guard.
export const updateWindowStatuses = WindowService.updateWindowStatuses.bind(WindowService);
export const deleteEndedWindows = WindowService.deleteEndedWindows.bind(WindowService);
export const getEndedWindowsCount = WindowService.getEndedWindowsCount.bind(WindowService);
export const isWindowActive = WindowService.isWindowActive.bind(WindowService);
export const hasWindowOpened = WindowService.hasWindowOpened.bind(WindowService);
export const createWindow = WindowService.createWindow.bind(WindowService);
export const updateWindow = WindowService.updateWindow.bind(WindowService);
export const deleteWindow = WindowService.deleteWindow.bind(WindowService);
export const deleteWindows = WindowService.deleteWindows.bind(WindowService);
export const getWindowsByTrack = WindowService.getWindowsByTrack.bind(WindowService);
export const getActiveWindow = WindowService.getActiveWindow.bind(WindowService);
export const getUpcomingWindows = WindowService.getUpcomingWindows.bind(WindowService);