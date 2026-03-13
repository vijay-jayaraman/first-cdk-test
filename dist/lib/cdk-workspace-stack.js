"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RedHatEc2Stack = void 0;
const cdk = __importStar(require("aws-cdk-lib"));
const ec2 = __importStar(require("aws-cdk-lib/aws-ec2"));
const iam = __importStar(require("aws-cdk-lib/aws-iam"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
class RedHatEc2Stack extends cdk.Stack {
    constructor(scope, id, props) {
        super(scope, id, props);
        // ─── VPC ────────────────────────────────────────────────────────────────
        // Single-AZ public VPC — no NAT gateway (cost-conscious for dev/test)
        const vpc = new ec2.Vpc(this, 'RedHatVpc', {
            maxAzs: 1,
            natGateways: 0,
            subnetConfiguration: [
                {
                    name: 'public',
                    subnetType: ec2.SubnetType.PUBLIC,
                    cidrMask: 24,
                },
            ],
        });
        // ─── Security Group ──────────────────────────────────────────────────────
        const securityGroup = new ec2.SecurityGroup(this, 'RedHatSG', {
            vpc,
            description: 'Security group for RHEL 9.4 EC2 instance',
            allowAllOutbound: true,
        });
        // SSH inbound — open to all (as requested); restrict to your IP for production
        securityGroup.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(22), 'Allow SSH from anywhere');
        // ─── IAM Role ────────────────────────────────────────────────────────────
        // AmazonSSMManagedInstanceCore allows AWS SSM Session Manager access
        // without requiring an SSH key pair
        const role = new iam.Role(this, 'RedHatEc2Role', {
            assumedBy: new iam.ServicePrincipal('ec2.amazonaws.com'),
            description: 'IAM role for RHEL 9.4 EC2 instance',
            managedPolicies: [
                iam.ManagedPolicy.fromAwsManagedPolicyName('AmazonSSMManagedInstanceCore'),
            ],
        });
        // ─── AMI: Red Hat Enterprise Linux 9.4 ──────────────────────────────────
        // Owner 309956199498 is the official Red Hat AWS account
        // The name pattern targets RHEL 9.4 x86_64 HVM marketplace images
        const rhel94Ami = ec2.MachineImage.lookup({
            name: 'RHEL-9.4*x86_64*',
            owners: ['309956199498'],
            filters: {
                'architecture': ['x86_64'],
                'virtualization-type': ['hvm'],
                'root-device-type': ['ebs'],
                'state': ['available'],
            },
        });
        // ─── UserData ────────────────────────────────────────────────────────────
        // Read the user management shell script and attach it as EC2 UserData.
        // The script is executed on first boot by cloud-init.
        // __dirname at runtime is dist/lib/ — go up two levels to reach project root
        const scriptPath = path.join(__dirname, '..', '..', 'scripts', 'user-management.sh');
        const userManagementScript = fs.readFileSync(scriptPath, 'utf8');
        const userData = ec2.UserData.forLinux({
            shebang: '#!/bin/bash -xe',
        });
        userData.addCommands(
        // Redirect all stdout/stderr to a log file for auditing
        'exec > >(tee /var/log/user-data.log | logger -t user-data -s 2>/dev/console) 2>&1', userManagementScript);
        // ─── EC2 Instance ────────────────────────────────────────────────────────
        const instance = new ec2.Instance(this, 'RedHatInstance', {
            vpc,
            vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
            instanceType: ec2.InstanceType.of(ec2.InstanceClass.T3, ec2.InstanceSize.MICRO),
            machineImage: rhel94Ami,
            securityGroup,
            role,
            userData,
            // 30 GB GP3 encrypted root volume
            blockDevices: [
                {
                    deviceName: '/dev/sda1',
                    volume: ec2.BlockDeviceVolume.ebs(30, {
                        volumeType: ec2.EbsDeviceVolumeType.GP3,
                        encrypted: true,
                        deleteOnTermination: true,
                    }),
                },
            ],
        });
        // ─── Outputs ─────────────────────────────────────────────────────────────
        new cdk.CfnOutput(this, 'InstanceId', {
            value: instance.instanceId,
            description: 'EC2 Instance ID',
            exportName: 'RedHatInstanceId',
        });
        new cdk.CfnOutput(this, 'InstancePublicIp', {
            value: instance.instancePublicIp,
            description: 'EC2 Instance Public IP Address',
            exportName: 'RedHatInstancePublicIp',
        });
        new cdk.CfnOutput(this, 'SSMConnectCommand', {
            value: `aws ssm start-session --target ${instance.instanceId} --region ${this.region}`,
            description: 'AWS SSM Session Manager connect command (no key pair needed)',
        });
        new cdk.CfnOutput(this, 'UserDataLogPath', {
            value: '/var/log/user-data.log',
            description: 'Path to UserData execution log on the instance',
        });
    }
}
exports.RedHatEc2Stack = RedHatEc2Stack;
