// Bookmark Controller - Handle bookmark operations

const prisma = require("../../config/database.config");
const { catchAsync } = require("../../utils/helpers/catch-async.helper");

class BookmarkController {
  // GET /api/bookmarks
  getAllBookmarks = catchAsync(async (req, res, next) => {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User not authenticated" },
      });
    }
    const userId = BigInt(req.user.id);

    const bookmarks = await prisma.bookmark.findMany({
      where: { userId },
      include: { question: true },
    });

    return res.json({
      success: true,
      data: bookmarks.map((b) => ({
        id: Number(b.id),
        questionId: b.questionId ? Number(b.questionId) : null,
        questionPrompt: b.question?.prompt || "N/A",
        note: b.note,
        createdAt: b.createdAt,
      })),
    });
  });

  // POST /api/bookmarks
  addBookmark = catchAsync(async (req, res, next) => {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User not authenticated" },
      });
    }
    const userId = BigInt(req.user.id);
    const { questionId, note } = req.body;

    if (!questionId || !/^\d+$/.test(String(questionId))) {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: "Valid numeric questionId is required" },
      });
    }

    const bookmark = await prisma.bookmark.create({
      data: {
        userId,
        questionId: BigInt(questionId),
        note,
      },
    });

    return res.status(201).json({
      success: true,
      message: "Thêm bookmark thành công",
      data: {
        id: Number(bookmark.id),
      },
    });
  });

  // DELETE /api/bookmarks/:bookmarkId
  removeBookmark = catchAsync(async (req, res, next) => {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User not authenticated" },
      });
    }
    const { bookmarkId } = req.params;
    if (!/^\d+$/.test(bookmarkId)) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_PARAMS", message: "Invalid bookmark ID" },
      });
    }

    const deleted = await prisma.bookmark.deleteMany({
      where: { id: BigInt(bookmarkId), userId: BigInt(req.user.id) },
    });

    if (deleted.count === 0) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Bookmark not found" },
      });
    }

    return res.json({
      success: true,
      message: "Xóa bookmark thành công",
    });
  });

  // PATCH /api/bookmarks/:bookmarkId
  updateBookmark = catchAsync(async (req, res, next) => {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User not authenticated" },
      });
    }
    const { bookmarkId } = req.params;
    const { note } = req.body;
    if (!/^\d+$/.test(bookmarkId)) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_PARAMS", message: "Invalid bookmark ID" },
      });
    }

    const updated = await prisma.bookmark.updateMany({
      where: { id: BigInt(bookmarkId), userId: BigInt(req.user.id) },
      data: { note },
    });

    if (updated.count === 0) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Bookmark not found" },
      });
    }

    return res.json({
      success: true,
      message: "Cập nhật bookmark thành công",
      data: {
        id: Number(bookmarkId),
      },
    });
  });
}

module.exports = { BookmarkController };
