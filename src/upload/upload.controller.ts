import {
  Controller, Post, UseInterceptors, UploadedFiles, UploadedFile, BadRequestException, ForbiddenException, Body, UseGuards, Req,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { UploadService } from './upload.service';
import { OptionalAuthGuard } from '../auth/optional-auth.guard';
import { GuestLimitGuard } from '../auth/guest-limit.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

// Who may write to each folder.
const FOLDERS: Record<string, 'guest' | 'user' | 'admin'> = {
  requests: 'guest',
  reviews: 'user',
  product: 'admin',
  billboards: 'admin',
  categories: 'admin',
};
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif',
};

const VIDEOS: Record<string, string> = { 'video/mp4': 'mp4', 'video/webm': 'webm' };

@Controller('upload')
export class UploadController {
  constructor(private readonly uploadService: UploadService) {}

  @Post()
  @UseGuards(OptionalAuthGuard, GuestLimitGuard)
  @UseInterceptors(FilesInterceptor('files', 10, { limits: { fileSize: 15 * 1024 * 1024 } }))
  async uploadFiles(@Req() req: any, @UploadedFiles() files: any[], @Body('folder') folder?: string) {
    if (!files?.length) throw new BadRequestException('No files uploaded');
    const need = Object.hasOwn(FOLDERS, folder || '') ? FOLDERS[folder!] : null;
    if (!need) throw new BadRequestException('Unknown upload folder');
    const isAdmin = req.user?.role === 'ADMIN';
    if ((need === 'admin' && !isAdmin) || (need === 'user' && !req.user)) {
      throw new ForbiddenException('You may not upload here.');
    }
    const safe = files.map((file) => {
      const ext = EXTENSIONS[file.mimetype];
      if (!ext) throw new BadRequestException('Only JPG, PNG, WEBP, GIF or AVIF images are allowed');
      // The extension follows the checked type, never the name the client sent.
      const base = String(file.originalname || 'image').replace(/\.[^.]*$/, '').slice(0, 60);
      return { ...file, originalname: `${base}.${ext}` };
    });
    return { urls: await this.uploadService.uploadFiles(safe, folder!) };
  }

  // Apart from the pictures: larger, one at a time, and only for the admin.
  @Post('video')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 50 * 1024 * 1024 } }))
  async uploadVideo(@UploadedFile() file: any) {
    const ext = VIDEOS[file?.mimetype];
    if (!ext) throw new BadRequestException('Only MP4 or WEBM videos are allowed');
    const base = String(file.originalname || 'video').replace(/\.[^.]*$/, '').slice(0, 60);
    const [url] = await this.uploadService.uploadFiles([{ ...file, originalname: `${base}.${ext}` }], 'product');
    return { url };
  }

  @Post('cleanup-temp')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  async cleanupTemp(@Body('maxAgeMinutes') maxAgeMinutes?: number) {
    const ageMs = maxAgeMinutes !== undefined ? maxAgeMinutes * 60 * 1000 : 0;
    const result = this.uploadService.clearTempFiles(ageMs);
    return {
      success: true,
      message: `Cleared ${result.deletedCount} temporary file(s)`,
      errors: result.errors,
    };
  }
}
