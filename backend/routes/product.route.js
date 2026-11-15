import express from "express";
import mongoose from "mongoose";
import Product from "../models/Products.js";
import { protect, adminOnly } from "../middleware/protect.js";

const router = express.Router();

const ALLOWED_PRODUCT_FIELDS = [
  "name",
  "team",
  "price",
  "quality",
  "fitType",
  "collarType",
  "categories",
  "sizes",
  "images",
  "description",
  "lastVerifiedDate",
];

// Helper to filter allowed fields from req.body (prevents mass-assignment)
const sanitizeProductInput = (body = {}) => {
  const sanitized = {};
  for (const field of ALLOWED_PRODUCT_FIELDS) {
    if (body[field] !== undefined) {
      sanitized[field] = body[field];
    }
  }
  return sanitized;
};

// POST route for adding new Jerseys (Admin only)
router.post("/", protect, adminOnly, async (req, res) => {
  try {
    const productData = sanitizeProductInput(req.body);

    if (!productData.name || !productData.price) {
      return res.status(400).json({
        success: false,
        message: "Product name and price are required",
      });
    }

    const newJersey = new Product(productData);
    const savedJersey = await newJersey.save();

    res.status(201).json({
      success: true,
      message: "Jersey added successfully!",
      product: savedJersey,
    });
  } catch (error) {
    console.error("Failed to add jersey:", error.message);
    res.status(400).json({
      success: false,
      message: "Failed to add jersey. Please check input values.",
      details: error.name === "ValidationError" ? error.message : undefined,
    });
  }
});

// GET route to fetch all jerseys (hides items > 60 days old from public storefront unless includeArchived=true)
router.get("/", async (req, res) => {
  try {
    const { includeArchived, page, limit, search, category, team } = req.query;

    let query = {};
    if (includeArchived !== "true") {
      // Hide products where lastVerifiedDate is older than 60 days
      const sixtyDaysAgo = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);
      query = {
        $or: [
          { lastVerifiedDate: { $gte: sixtyDaysAgo } },
          { lastVerifiedDate: { $exists: false } },
        ],
      };
    }

    if (search) {
      const searchRegex = new RegExp(search.trim(), "i");
      query.$and = query.$and || [];
      query.$and.push({
        $or: [
          { name: searchRegex },
          { team: searchRegex },
          { categories: searchRegex },
        ],
      });
    }

    if (category) {
      query.categories = new RegExp(`^${category.trim()}$`, "i");
    }

    if (team) {
      query.team = new RegExp(team.trim(), "i");
    }

    const pageNum = parseInt(page, 10) > 0 ? parseInt(page, 10) : 1;
    const limitNum = parseInt(limit, 10) > 0 ? Math.min(parseInt(limit, 10), 100) : 0; // 0 = all

    let queryBuilder = Product.find(query).sort({ createdAt: -1 });

    if (limitNum > 0) {
      const totalCount = await Product.countDocuments(query);
      const jerseys = await queryBuilder.skip((pageNum - 1) * limitNum).limit(limitNum);
      return res.status(200).json({
        success: true,
        data: jerseys,
        products: jerseys,
        total: totalCount,
        page: pageNum,
        totalPages: Math.ceil(totalCount / limitNum),
      });
    }

    const allJerseys = await queryBuilder;
    res.status(200).json({
      success: true,
      data: allJerseys,
      products: allJerseys,
      count: allJerseys.length,
    });
  } catch (error) {
    console.error("Failed to fetch jerseys:", error.message);
    res.status(500).json({
      success: false,
      message: "Failed to fetch jerseys",
    });
  }
});

// GET specific jersey by ID
router.get("/:id", async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({
      success: false,
      message: "Invalid product ID format",
    });
  }

  try {
    const singleJersey = await Product.findById(id);

    if (!singleJersey) {
      return res.status(404).json({
        success: false,
        message: "Jersey not found",
      });
    }

    res.status(200).json({
      success: true,
      data: singleJersey,
      product: singleJersey,
    });
  } catch (error) {
    console.error("Failed to fetch jersey:", error.message);
    res.status(500).json({
      success: false,
      message: "Failed to fetch jersey",
    });
  }
});

// UPDATE route to edit a specific jersey (Admin only)
router.put("/:id", protect, adminOnly, async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({
      success: false,
      message: "Invalid product ID format",
    });
  }

  const sanitizedUpdate = sanitizeProductInput(req.body);

  try {
    const updatedJersey = await Product.findByIdAndUpdate(id, sanitizedUpdate, {
      returnDocument: "after",
      runValidators: true,
    });

    if (!updatedJersey) {
      return res.status(404).json({
        success: false,
        message: "Jersey not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Jersey updated successfully",
      data: updatedJersey,
      product: updatedJersey,
    });
  } catch (error) {
    console.error("Failed to update jersey:", error.message);
    res.status(400).json({
      success: false,
      message: "Failed to update jersey",
      details: error.name === "ValidationError" ? error.message : undefined,
    });
  }
});

// DELETE route to remove a jersey (Admin only)
router.delete("/:id", protect, adminOnly, async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({
      success: false,
      message: "Invalid product ID format",
    });
  }

  try {
    const deletedJersey = await Product.findByIdAndDelete(id);

    if (!deletedJersey) {
      return res.status(404).json({
        success: false,
        message: "Jersey not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Jersey deleted successfully!",
    });
  } catch (error) {
    console.error("Failed to delete jersey:", error.message);
    return res.status(500).json({
      success: false,
      message: "Server error while deleting jersey",
    });
  }
});

export default router;
