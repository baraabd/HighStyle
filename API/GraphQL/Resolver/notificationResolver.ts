import Notification = require("../../Model/notificationModel");

export = { Query: { getAllNotification: () => Notification.find().sort({ createdAt: -1 }) } };
