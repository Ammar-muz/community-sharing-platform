const express = require('express');
const router = express.Router();
const Review = require('../models/Review');
const auth = require('../middleware/auth');

// Add a review
router.post('/', auth, async (req, res) => {
  try {
    const review = new Review({ ...req.body, userId: req.user.id });
    const savedReview = await review.save();

    res.status(201).json(savedReview);
  } catch (error) {
    console.error('Add review error:', error);
    res.status(500).json({
      msg: 'Failed to add review'
    });
  }
});

// Get reviews for a specific item
router.get('/:itemId', async (req, res) => {
  try {
    const reviews = await Review.find({
      itemId: req.params.itemId
    }).populate('userId', 'name').sort({ createdAt: -1 });

    res.json(reviews);
  } catch (error) {
    res.status(500).json({
      message: 'Failed to get item reviews',
      error: error.message
    });
  }
});

// Get all reviews
router.get('/', async (req, res) => {
  try {
    const reviews = await Review.find().sort({ createdAt: -1 });
    res.json(reviews);
  } catch (error) {
    res.status(500).json({
      message: 'Failed to get reviews',
      error: error.message
    });
  }
});

module.exports = router;