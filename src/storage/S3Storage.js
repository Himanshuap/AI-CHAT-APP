const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');

class S3Storage {
  // The SDK reads AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY from the environment by itself
  constructor({ bucket, region, client = new S3Client({ region }) }) {
    this.bucket = bucket;
    this.region = region;
    this.client = client;
  }

  // Same method as LocalStorage. The bucket must allow public reads, so browsers can show the image.
  async save({ buffer, fileName, mimeType }) {
    const key = `uploads/${fileName}`;
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: buffer, ContentType: mimeType })
    );
    return `https://${this.bucket}.s3.${this.region}.amazonaws.com/${key}`;
  }
}

module.exports = S3Storage;
