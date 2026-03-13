#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { RedHatEc2Stack } from '../lib/cdk-workspace-stack';

const app = new cdk.App();

new RedHatEc2Stack(app, 'RedHatEc2Stack', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION ?? 'us-east-1',
  },
  description: 'Red Hat Enterprise Linux 9.4 EC2 instance with user management',
});

app.synth();
