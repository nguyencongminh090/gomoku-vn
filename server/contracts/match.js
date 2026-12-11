// @ts-check
'use strict';

/** match.js — Contracts for the home-feed socket events (F581). Pure module. */

const { anyPayload } = require('./common-lobby');

const homeSubscribeSchema = anyPayload;
const homeUnsubscribeSchema = anyPayload;

module.exports = { homeSubscribeSchema, homeUnsubscribeSchema };
