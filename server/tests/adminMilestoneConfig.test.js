import assert from "node:assert/strict";
import test from "node:test";
import Milestone from "../models/Milestone.js";
import {
  createMilestone,
  updateMilestone,
} from "../controllers/adminMilestone.controller.js";

const makeResponse = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

const validRewardTemplate = {
  title: "Test reward",
  type: "freeRide",
};

test("admin milestone creation still accepts supported triggers", async (t) => {
  let created;
  t.mock.method(Milestone, "create", async (document) => {
    created = document;
    return document;
  });
  const response = makeResponse();

  await createMilestone(
    {
      body: {
        name: "Supported ride milestone",
        triggerType: "RIDES",
        threshold: 5,
        rewardTemplate: validRewardTemplate,
      },
    },
    response,
  );

  assert.equal(response.statusCode, 201);
  assert.equal(created.triggerType, "RIDES");
});

test("admin milestone creation rejects unsupported birthday triggers", async (t) => {
  let createCalled = false;
  t.mock.method(Milestone, "create", async () => {
    createCalled = true;
  });
  const response = makeResponse();

  await createMilestone(
    {
      body: {
        name: "Unsupported birthday",
        triggerType: "BIRTHDAY",
        threshold: 0,
        rewardTemplate: validRewardTemplate,
      },
    },
    response,
  );

  assert.equal(response.statusCode, 400);
  assert.match(response.body.message, /Birthday milestones are not supported/);
  assert.equal(createCalled, false);
});

test("admin milestone updates cannot switch a supported trigger to birthday", async (t) => {
  let saveCalled = false;
  const milestone = {
    triggerType: "RIDES",
    name: "Existing ride milestone",
    threshold: 5,
    rewardTemplate: { ...validRewardTemplate },
    isActive: true,
    async save() {
      saveCalled = true;
      return this;
    },
  };
  t.mock.method(Milestone, "findById", async () => milestone);
  const response = makeResponse();

  await updateMilestone(
    {
      params: { id: "local-test-milestone" },
      body: { triggerType: "BIRTHDAY" },
    },
    response,
  );

  assert.equal(response.statusCode, 400);
  assert.equal(milestone.triggerType, "RIDES");
  assert.equal(saveCalled, false);
});

test("admin milestone editing still allows supported trigger changes", async (t) => {
  const milestone = {
    triggerType: "RIDES",
    name: "Existing ride milestone",
    threshold: 5,
    rewardTemplate: { ...validRewardTemplate },
    isActive: true,
    async save() {
      return this;
    },
  };
  t.mock.method(Milestone, "findById", async () => milestone);
  const response = makeResponse();

  await updateMilestone(
    {
      params: { id: "local-test-milestone" },
      body: { triggerType: "SPEND" },
    },
    response,
  );

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.triggerType, "SPEND");
});

test("legacy birthday milestones can be edited without changing their trigger", async (t) => {
  const milestone = {
    triggerType: "BIRTHDAY",
    name: "Legacy birthday milestone",
    threshold: 0,
    rewardTemplate: { ...validRewardTemplate },
    isActive: true,
    async save() {
      return this;
    },
  };
  t.mock.method(Milestone, "findById", async () => milestone);
  const response = makeResponse();

  await updateMilestone(
    {
      params: { id: "legacy-milestone" },
      body: {
        name: "Legacy birthday milestone updated",
        triggerType: "BIRTHDAY",
      },
    },
    response,
  );

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.triggerType, "BIRTHDAY");
  assert.equal(response.body.name, "Legacy birthday milestone updated");
});
